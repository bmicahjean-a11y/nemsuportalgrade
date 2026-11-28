import type { Context } from '@netlify/server'
import { and, asc, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm'
import { database } from '../../db/index.js'
import { approvedTeachers, grades, reviews, sessions, students } from '../../db/schema.js'
import {
  cleanExpired, clearSessionCookie, createSession, currentSession, deleteSession, emailAddress, exactInteger,
  failure, field, json, PortalError, readBody, requireSession, schoolIdentifier, throttle,
} from '../shared/portal.js'

const reviewQueueLock = 77425109

const sessionView = (account: { role: string; admin: boolean; name: string; schoolId: string | null } | null) => account && ({
  role: account.role,
  admin: account.role === 'teacher' && account.admin,
  name: account.name,
  schoolId: account.schoolId,
})

async function signIn(request: Request, context: Context) {
  const body = await readBody(request)
  const role = body.role === 'teacher' ? 'teacher' : 'student'
  const administrator = role === 'teacher' && body.administrator === true
  const identifier = role === 'teacher' ? field(body.identifier, 'school email', 254).toLowerCase() : schoolIdentifier(body.identifier)
  const password = body.password
  if (typeof password !== 'string' || !password.length || password.length > 256) {
    throw new PortalError(400, 'Enter a valid password.')
  }
  await throttle(['sign-in-ip', context.ip || 'unknown'], 60)
  await throttle(['sign-in-account', role, identifier], 12)
  const student = role === 'student' ? (await database().select().from(students).where(and(
    eq(students.schoolId, identifier), isNull(students.removedAt), isNotNull(students.identityId),
  )).limit(1))[0] : null
  const invalid = new PortalError(401, role === 'student'
    ? 'The school ID or password doesn’t match an active student account.'
    : administrator ? 'The administrator email or password doesn’t match. Check your credentials and try again.' : 'The email or password doesn’t match an approved teacher account.')
  if (role === 'student' && !student) throw invalid

  const site = process.env.URL || context.site.url
  if (!site) throw new PortalError(503, 'Sign-in is not available right now.')
  const identity = new URL('/.netlify/identity/', site)
  identity.protocol = 'https:'
  const tokenResponse = await fetch(new URL('token', identity), {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'password', username: student?.email ?? identifier, password }),
    signal: AbortSignal.timeout(9_000),
    redirect: 'error',
  })
  if (tokenResponse.status === 429) throw new PortalError(429, 'Too many attempts. Please try again in a few minutes.')
  if ([400, 401, 403].includes(tokenResponse.status)) throw invalid
  if (!tokenResponse.ok) throw new PortalError(503, 'Sign-in is not available right now.')
  const token = await tokenResponse.json()
  if (typeof token.access_token !== 'string') throw invalid
  const userResponse = await fetch(new URL('user', identity), {
    headers: { Authorization: `Bearer ${token.access_token}` },
    signal: AbortSignal.timeout(9_000),
    redirect: 'error',
  })
  if (!userResponse.ok) throw invalid
  const user = await userResponse.json()
  if (typeof user.id !== 'string') throw invalid
  const roles = [user.app_metadata?.roles, user.app_metadata?.authorization?.roles]
  const hasRole = (name: string) => roles.some((value) => Array.isArray(value) && value.includes(name))
  if (role === 'teacher' && !hasRole('teacher')) throw invalid
  const admin = role === 'teacher' && hasRole('admin')
  if (administrator && !admin) throw new PortalError(403, 'This account doesn’t have administrator access. Use the Teacher sign-in instead.')
  if (role === 'student' && user.id !== student?.identityId) throw invalid

  const name = student?.name || (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim().slice(0, 100)) || identifier.split('@')[0]
  await deleteSession(request)
  const cookie = await createSession({ role, admin, name, identityId: user.id, studentId: student?.id })
  context.waitUntil(cleanExpired().catch(() => {}))
  return json({ account: sessionView({ role, admin, name, schoolId: student?.schoolId ?? null }) }, 200, cookie)
}

const gradeFields = {
  id: grades.id, studentId: grades.studentId, year: grades.year, semester: grades.semester,
  subject: grades.subject, score: grades.score,
}

const reviewFields = {
  id: reviews.id, message: reviews.message, queuedAt: reviews.queuedAt, completedAt: reviews.completedAt,
  subject: grades.subject, year: grades.year, semester: grades.semester, studentName: students.name,
  schoolId: students.schoolId, studentId: students.id,
}

export default async function handle(request: Request, context: Context) {
  const url = new URL(request.url)
  const route = `${request.method} ${url.pathname.replace(/\/$/, '')}`
  try {
    switch (route) {
      case 'GET /api/me':
        return json({ account: sessionView(await currentSession(request)) })
      case 'POST /api/login':
        return await signIn(request, context)
      case 'POST /api/logout':
        await readBody(request)
        await deleteSession(request)
        return json({ account: null }, 200, clearSessionCookie)
      case 'GET /api/students': {
        await requireSession(request, 'teacher')
        const list = await database().select({ id: students.id, name: students.name, schoolId: students.schoolId, email: students.email })
          .from(students).where(and(isNull(students.removedAt), isNotNull(students.identityId))).orderBy(asc(students.name), asc(students.id))
        return json({ students: list })
      }
      case 'POST /api/students/remove': {
        await requireSession(request, 'teacher')
        const body = await readBody(request)
        const studentId = exactInteger(body.studentId, 'student', 1, 2_147_483_647)
        const removed = await database().transaction(async (transaction) => {
          await transaction.execute(sql`select pg_advisory_xact_lock(${reviewQueueLock}::bigint)`)
          const [record] = await transaction.update(students).set({ removedAt: new Date() }).where(and(
            eq(students.id, studentId), isNull(students.removedAt), isNotNull(students.identityId),
          )).returning({ id: students.id })
          if (record) await transaction.delete(sessions).where(eq(sessions.studentId, studentId))
          return record
        })
        if (!removed) throw new PortalError(404, 'This student account is no longer active.')
        return json({ ok: true })
      }
      case 'GET /api/teachers/approved': {
        await requireSession(request, 'teacher')
        const list = await database().select({ email: approvedTeachers.email, approvedAt: approvedTeachers.approvedAt })
          .from(approvedTeachers).orderBy(asc(approvedTeachers.email)).limit(500)
        return json({ approvals: list })
      }
      case 'POST /api/teachers/approve': {
        const account = await requireSession(request, 'teacher')
        const body = await readBody(request)
        const email = emailAddress(body.email, 'teacher email')
        await throttle(['approve-teacher', account.identityId], 100)
        const [student] = await database().select({ id: students.id }).from(students).where(eq(students.email, email)).limit(1)
        if (student) throw new PortalError(409, 'That email belongs to a student record and can’t be approved as a teacher.')
        const [entry] = await database().insert(approvedTeachers).values({ email, approvedBy: account.identityId })
          .onConflictDoNothing().returning({ email: approvedTeachers.email })
        if (!entry) throw new PortalError(409, 'That email is already approved.')
        return json({ ok: true }, 201)
      }
      case 'POST /api/teachers/unapprove': {
        await requireSession(request, 'teacher')
        const body = await readBody(request)
        const email = emailAddress(body.email, 'teacher email')
        const [entry] = await database().delete(approvedTeachers).where(eq(approvedTeachers.email, email)).returning({ email: approvedTeachers.email })
        if (!entry) throw new PortalError(404, 'That email is no longer on the approved list.')
        return json({ ok: true })
      }
      case 'GET /api/grades': {
        const account = await requireSession(request)
        const studentId = account.role === 'teacher'
          ? exactInteger(Number(url.searchParams.get('student')), 'student', 1, 2_147_483_647)
          : account.studentId!
        const list = await database().select(gradeFields).from(grades).innerJoin(students, eq(students.id, grades.studentId))
          .where(and(eq(grades.studentId, studentId), isNull(students.removedAt)))
          .orderBy(desc(grades.year), desc(grades.semester), asc(grades.subject))
        return json({ grades: list })
      }
      case 'POST /api/grades': {
        await requireSession(request, 'teacher')
        const body = await readBody(request)
        const studentId = exactInteger(body.studentId, 'student', 1, 2_147_483_647)
        const year = exactInteger(body.year, 'school year start (1900–2199)', 1900, 2199)
        const semester = exactInteger(body.semester, 'semester', 1, 2)
        const subject = field(body.subject, 'subject', 100)
        const score = exactInteger(body.score, 'score (0–100)', 0, 100)
        await database().transaction(async (transaction) => {
          const [student] = await transaction.select({ id: students.id }).from(students).where(and(
            eq(students.id, studentId), isNull(students.removedAt), isNotNull(students.identityId),
          )).for('update')
          if (!student) throw new PortalError(404, 'This student account is no longer active.')
          await transaction.insert(grades).values({ studentId, year, semester, subject, score }).onConflictDoUpdate({
            target: [grades.studentId, grades.year, grades.semester, grades.subject], set: { score },
          })
        })
        return json({ ok: true })
      }
      case 'GET /api/reviews': {
        const account = await requireSession(request)
        const query = database().select(reviewFields).from(reviews).innerJoin(grades, eq(reviews.gradeId, grades.id))
          .innerJoin(students, eq(grades.studentId, students.id))
        const list = account.role === 'teacher'
          ? await query.where(and(isNull(reviews.completedAt), isNull(students.removedAt))).orderBy(asc(reviews.id)).limit(100)
          : await query.where(and(eq(students.id, account.studentId!), isNull(students.removedAt))).orderBy(desc(reviews.id)).limit(100)
        return json({ reviews: list })
      }
      case 'POST /api/reviews/join': {
        const account = await requireSession(request, 'student')
        const body = await readBody(request)
        const gradeId = exactInteger(body.gradeId, 'grade', 1, 2_147_483_647)
        const message = field(body.message, 'review reason', 800)
        await database().transaction(async (transaction) => {
          await transaction.execute(sql`select pg_advisory_xact_lock(${reviewQueueLock}::bigint)`)
          const [grade] = await transaction.select({ id: grades.id }).from(grades).innerJoin(students, eq(grades.studentId, students.id))
            .where(and(eq(grades.id, gradeId), eq(students.id, account.studentId!), isNull(students.removedAt))).limit(1)
          if (!grade) throw new PortalError(404, 'That grade is not available.')
          const [entry] = await transaction.insert(reviews).values({ gradeId, message }).onConflictDoNothing().returning({ id: reviews.id })
          if (!entry) throw new PortalError(409, 'This grade already has a request in the queue.')
        })
        return json({ ok: true }, 201)
      }
      case 'POST /api/reviews/complete': {
        const account = await requireSession(request, 'teacher')
        const body = await readBody(request)
        const expected = exactInteger(body.id, 'request', 1, 2_147_483_647)
        await database().transaction(async (transaction) => {
          await transaction.execute(sql`select pg_advisory_xact_lock(${reviewQueueLock}::bigint)`)
          const [first] = await transaction.select({ id: reviews.id }).from(reviews).innerJoin(grades, eq(reviews.gradeId, grades.id))
            .innerJoin(students, eq(grades.studentId, students.id)).where(and(isNull(reviews.completedAt), isNull(students.removedAt)))
            .orderBy(asc(reviews.id)).limit(1)
          if (first?.id !== expected) throw new PortalError(409, 'The queue has changed. Refresh it and review the first request.')
          await transaction.update(reviews).set({ completedAt: new Date(), completedBy: account.identityId }).where(eq(reviews.id, first.id))
        })
        return json({ ok: true })
      }
      default:
        return json({ error: 'This action is not available.' }, 404)
    }
  } catch (error) {
    return failure(error)
  }
}
