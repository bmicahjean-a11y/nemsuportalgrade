import { randomBytes } from 'node:crypto'
import { admin, requestPasswordRecovery } from '@netlify/identity'
import { and, eq, isNull } from 'drizzle-orm'
import { database } from '../../db/index.js'
import { approvedTeachers, students } from '../../db/schema.js'
import { emailAddress, failure, field, json, PortalError, readBody, requireSession, schoolIdentifier, throttle } from '../shared/portal.js'

export const config = { path: '/api/students/create' }

async function existingStudentAccount(email: string) {
  for (let page = 1; page <= 20; page++) {
    const users = await admin.listUsers({ page, perPage: 100 })
    const user = users.find((candidate) => candidate.email?.trim().toLowerCase() === email)
    if (user) {
      const authorization = user.appMetadata?.authorization as { roles?: unknown } | undefined
      const roles = [user.roles, authorization?.roles]
      if (user.role === 'admin' || roles.some((list) => Array.isArray(list) && (list.includes('teacher') || list.includes('admin')))) {
        throw new PortalError(409, 'That email belongs to a staff account. Use a different student email.')
      }
      if (!user.confirmedAt || !user.confirmationSentAt) {
        throw new PortalError(409, 'Ask the student to confirm the email on their basic account before linking it.')
      }
      return user.id
    }
    if (users.length < 100) break
  }
  throw new PortalError(409, 'That email could not be registered or linked to a verified account.')
}

export default async function createStudent(request: Request) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)
  try {
    const account = await requireSession(request, 'teacher')
    const body = await readBody(request)
    const schoolId = schoolIdentifier(body.schoolId)
    const name = field(body.name, 'student name', 100)
    const email = emailAddress(body.email, 'student email')
    await throttle(['create-student', account.identityId], 100)
    const [approval] = await database().select({ email: approvedTeachers.email }).from(approvedTeachers).where(eq(approvedTeachers.email, email)).limit(1)
    if (approval) throw new PortalError(409, 'That email is approved for a teacher account. Use a different student email.')

    const [record] = await database().insert(students).values({ name, email, schoolId }).onConflictDoNothing().returning({ id: students.id })
    if (!record) throw new PortalError(409, 'That school ID or email already belongs to a student record.')

    let createdIdentityId: string | undefined
    try {
      const identityId = await admin.createUser({
        email,
        password: randomBytes(32).toString('base64url'),
        data: { user_metadata: { full_name: name } },
      }).then((user) => {
        createdIdentityId = user.id
        return user.id
      }, (error) => {
        if (error && typeof error === 'object' && 'status' in error && [400, 409, 422].includes(Number(error.status))) {
          return existingStudentAccount(email)
        }
        throw error
      })
      if (!identityId) throw new Error()
      await database().update(students).set({ identityId }).where(eq(students.id, record.id))
    } catch (error) {
      if (createdIdentityId) {
        const deleted = await admin.deleteUser(createdIdentityId).then(() => true, () => false)
        if (!deleted) throw new PortalError(503, 'Account setup could not finish. Contact the school administrator before retrying.')
      }
      await database().delete(students).where(and(eq(students.id, record.id), isNull(students.identityId)))
      if (error instanceof PortalError) throw error
      throw new PortalError(503, 'The account could not be created right now. Please try again.')
    }

    const linkedExisting = !createdIdentityId
    const emailSent = !linkedExisting && await requestPasswordRecovery(email).then(() => true, () => false)
    return json({ student: { id: record.id, name, email, schoolId }, linkedExisting, emailSent }, 201)
  } catch (error) {
    return failure(error)
  }
}
