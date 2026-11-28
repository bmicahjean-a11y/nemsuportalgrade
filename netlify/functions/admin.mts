import { createHash, timingSafeEqual } from 'node:crypto'
import type { Context } from '@netlify/types'
import { admin } from '@netlify/identity'
import { eq } from 'drizzle-orm'
import { database } from '../../db/index.js'
import { approvedTeachers, students } from '../../db/schema.js'
import { emailAddress, failure, field, json, PortalError, readBody, requireAdmin, throttle } from '../shared/portal.js'

// Administrator tools. Account creation needs the Identity operator token, which is only
// available to Netlify Functions, so these routes live here rather than in the portal server.
//
// The first administrator account is created from the PORTAL_ADMIN_EMAIL and
// PORTAL_ADMIN_PASSWORD project environment variables. Signing in on the Teacher tab with
// exactly those credentials creates the account once; after that it is an ordinary login.
export const config = { path: ['/api/admin/setup', '/api/admin/teachers'] }

const sameSecret = (a: string, b: string) => {
  const left = createHash('sha256').update(a).digest()
  const right = createHash('sha256').update(b).digest()
  return timingSafeEqual(left, right)
}

const identityStatus = (error: unknown) => error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0

function newPassword(value: unknown) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 256 || !value.trim()) {
    throw new PortalError(400, 'Enter a password with at least 8 characters.')
  }
  return value
}

async function setupAdministrator(request: Request, context: Context) {
  const body = await readBody(request)
  const notAvailable = new PortalError(404, 'Administrator setup is not available.')
  const expectedEmail = process.env.PORTAL_ADMIN_EMAIL?.trim().toLowerCase()
  const expectedPassword = process.env.PORTAL_ADMIN_PASSWORD
  if (!expectedEmail || !expectedPassword || typeof body.email !== 'string' || typeof body.password !== 'string') throw notAvailable
  await throttle(['admin-setup', context.ip || 'unknown'], 10)
  const email = body.email.trim().toLowerCase()
  const emailMatches = sameSecret(email, expectedEmail)
  const passwordMatches = sameSecret(body.password, expectedPassword)
  if (!emailMatches || !passwordMatches) throw notAvailable

  try {
    await admin.createUser({
      email: expectedEmail,
      password: expectedPassword,
      data: { app_metadata: { roles: ['teacher', 'admin'] }, user_metadata: { full_name: 'Administrator' } },
    })
  } catch (error) {
    // The account already exists, so setup has been done. Sign-in handles it from here.
    if ([400, 409, 422].includes(identityStatus(error))) throw notAvailable
    throw new PortalError(503, 'The administrator account could not be created right now. Please try again.')
  }
  return json({ created: true }, 201)
}

async function listTeachers(request: Request) {
  await requireAdmin(request)
  const teachers = []
  for (let page = 1; page <= 20; page++) {
    const users = await admin.listUsers({ page, perPage: 100 })
    for (const user of users) {
      if (!user.roles?.includes('teacher')) continue
      teachers.push({ id: user.id, name: user.name ?? '', email: user.email ?? '', admin: user.roles.includes('admin'), createdAt: user.createdAt ?? null })
    }
    if (users.length < 100) break
  }
  teachers.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email))
  return json({ teachers })
}

async function createTeacher(request: Request) {
  const account = await requireAdmin(request)
  // Confirm the administrator role is still present in Identity before granting access to anyone else.
  const current = await admin.getUser(account.identityId).catch(() => null)
  if (!current?.roles?.includes('admin')) throw new PortalError(403, 'Only the portal administrator can do that.')

  const body = await readBody(request)
  const name = field(body.name, 'teacher name', 100)
  const email = emailAddress(body.email, 'teacher email')
  const password = newPassword(body.password)
  await throttle(['create-teacher', account.identityId], 100)

  const [student] = await database().select({ id: students.id }).from(students).where(eq(students.email, email)).limit(1)
  if (student) throw new PortalError(409, 'That email belongs to a student record. Use a different teacher email.')
  // Recording the approval keeps the Identity sign-up check consistent with other teacher accounts.
  const [approval] = await database().insert(approvedTeachers).values({ email, approvedBy: account.identityId })
    .onConflictDoNothing().returning({ email: approvedTeachers.email })

  try {
    await admin.createUser({
      email,
      password,
      data: { app_metadata: { roles: ['teacher'] }, user_metadata: { full_name: name } },
    })
  } catch (error) {
    if (approval) await database().delete(approvedTeachers).where(eq(approvedTeachers.email, email)).catch(() => {})
    const status = identityStatus(error)
    if ([409, 422].includes(status)) throw new PortalError(409, 'That email already has a portal login, or Identity rejected the password. Try a different email or a longer password.')
    if (status === 400) throw new PortalError(400, 'Identity rejected that email or password. Check them and try again.')
    throw new PortalError(503, 'The teacher account could not be created right now. Please try again.')
  }
  return json({ teacher: { name, email } }, 201)
}

export default async function handle(request: Request, context: Context) {
  const route = `${request.method} ${new URL(request.url).pathname.replace(/\/$/, '')}`
  try {
    switch (route) {
      case 'POST /api/admin/setup': return await setupAdministrator(request, context)
      case 'GET /api/admin/teachers': return await listTeachers(request)
      case 'POST /api/admin/teachers': return await createTeacher(request)
      default: return json({ error: 'Not found.' }, 404)
    }
  } catch (error) {
    return failure(error)
  }
}
