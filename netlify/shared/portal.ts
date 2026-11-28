import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm'
import { database } from '../../db/index.js'
import { loginLimits, sessions, students } from '../../db/schema.js'

const cookieName = '__Host-northfield'
const sessionSeconds = 60 * 60 * 4
const digest = (value: string) => createHash('sha256').update(value).digest('hex')

export class PortalError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

export function json(value: unknown, status = 200, cookie?: string) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (cookie) headers.set('Set-Cookie', cookie)
  return Response.json(value, { status, headers })
}

export function failure(error: unknown) {
  if (error instanceof PortalError) return json({ error: error.message }, error.status)
  console.error('Portal request failed unexpectedly.')
  return json({ error: 'The portal is temporarily unavailable. Please try again.' }, 500)
}

export async function readBody(request: Request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    throw new PortalError(415, 'Expected form data.')
  }
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    throw new PortalError(403, 'Please submit the form from the portal.')
  }
  const reader = request.body?.getReader()
  if (!reader) throw new PortalError(400, 'The form is empty.')
  const decoder = new TextDecoder()
  let raw = ''
  let bytes = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    if (bytes > 8_192) {
      await reader.cancel()
      throw new PortalError(413, 'The form is too large.')
    }
    raw += decoder.decode(value, { stream: true })
  }
  try {
    const data: unknown = JSON.parse(raw + decoder.decode())
    if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error()
    return data as Record<string, unknown>
  } catch {
    throw new PortalError(400, 'The form could not be read.')
  }
}

export function field(value: unknown, label: string, max: number) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new PortalError(400, `Enter a valid ${label}.`)
  }
  return value.trim()
}

export function emailAddress(value: unknown, label: string) {
  const email = field(value, label, 254).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new PortalError(400, `Enter a valid ${label}.`)
  return email
}

export function exactInteger(value: unknown, label: string, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new PortalError(400, `Enter a valid ${label}.`)
  }
  return value
}

export function schoolIdentifier(value: unknown) {
  const normalized = field(value, 'school ID', 40).toUpperCase()
  if (!/^[A-Z0-9][A-Z0-9-]*$/.test(normalized)) {
    throw new PortalError(400, 'Use only letters, numbers, and hyphens in the school ID.')
  }
  return normalized
}

const tokenDigest = (request: Request) => {
  const value = request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-northfield=([a-f0-9]{64})(?:;|$)/)?.[1]
  return value ? digest(value) : undefined
}

export async function currentSession(request: Request) {
  const key = tokenDigest(request)
  if (!key) return null
  const [account] = await database().select({
    role: sessions.role,
    admin: sessions.admin,
    identityId: sessions.identityId,
    studentId: sessions.studentId,
    name: sessions.name,
    schoolId: students.schoolId,
    activeStudent: students.id,
  }).from(sessions).leftJoin(students, and(eq(sessions.studentId, students.id), isNull(students.removedAt)))
    .where(and(eq(sessions.digest, key), gt(sessions.expiresAt, new Date()))).limit(1)
  return account && (account.role === 'teacher' || account.activeStudent) ? account : null
}

export async function requireSession(request: Request, role?: 'teacher' | 'student') {
  const account = await currentSession(request)
  if (!account) throw new PortalError(401, 'Please sign in to continue.')
  if (role && account.role !== role) throw new PortalError(403, 'You do not have permission to do that.')
  return account
}

export async function requireAdmin(request: Request) {
  const account = await requireSession(request, 'teacher')
  if (!account.admin) throw new PortalError(403, 'Only the portal administrator can do that.')
  return account
}

export const clearSessionCookie = `${cookieName}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`

export async function deleteSession(request: Request) {
  const key = tokenDigest(request)
  if (key) await database().delete(sessions).where(eq(sessions.digest, key))
}

export async function createSession(account: Omit<typeof sessions.$inferInsert, 'digest' | 'expiresAt'>) {
  const token = randomBytes(32).toString('hex')
  await database().insert(sessions).values({
    ...account,
    digest: digest(token),
    expiresAt: new Date(Date.now() + sessionSeconds * 1_000),
  })
  return `${cookieName}=${token}; Path=/; Max-Age=${sessionSeconds}; HttpOnly; Secure; SameSite=Lax`
}

export async function throttle(keyParts: string[], max: number, minutes = 15) {
  const now = new Date()
  const resetAt = new Date(now.getTime() + minutes * 60_000)
  const [entry] = await database().insert(loginLimits).values({ key: digest(keyParts.join(':')), hits: 1, resetAt })
    .onConflictDoUpdate({ target: loginLimits.key, set: {
      hits: sql`case when ${loginLimits.resetAt} <= ${now.toISOString()}::timestamptz then 1 else least(${loginLimits.hits} + 1, ${max + 1}) end`,
      resetAt: sql`case when ${loginLimits.resetAt} <= ${now.toISOString()}::timestamptz then ${resetAt.toISOString()}::timestamptz else ${loginLimits.resetAt} end`,
    } }).returning({ hits: loginLimits.hits })
  if (entry.hits > max) throw new PortalError(429, 'Too many attempts. Please wait a few minutes and try again.')
}

export async function cleanExpired() {
  const now = new Date()
  await Promise.all([
    database().delete(sessions).where(lt(sessions.expiresAt, now)),
    database().delete(loginLimits).where(lt(loginLimits.resetAt, now)),
  ])
}
