import { randomBytes } from 'node:crypto'
import { admin, requestPasswordRecovery } from '@netlify/identity'
import { and, eq, isNull } from 'drizzle-orm'
import { database } from '../../db/index.js'
import { approvedTeachers, students } from '../../db/schema.js'
import { emailAddress, failure, field, json, PortalError, readBody, requireSession, schoolIdentifier, throttle } from '../shared/portal.js'

export const config = { path: '/api/students/create' }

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

    let identityId: string | undefined
    try {
      const user = await admin.createUser({
        email,
        password: randomBytes(32).toString('base64url'),
        data: { user_metadata: { full_name: name } },
      })
      identityId = user.id
      if (!identityId) throw new Error()
      await database().update(students).set({ identityId }).where(eq(students.id, record.id))
    } catch (error) {
      if (identityId) {
        const deleted = await admin.deleteUser(identityId).then(() => true, () => false)
        if (!deleted) throw new PortalError(503, 'Account setup could not finish. Contact the school administrator before retrying.')
      }
      await database().delete(students).where(and(eq(students.id, record.id), isNull(students.identityId)))
      if (error && typeof error === 'object' && 'status' in error && [400, 409, 422].includes(Number(error.status))) {
        throw new PortalError(409, 'That email could not be registered. Use an email without an existing portal login.')
      }
      throw new PortalError(503, 'The account could not be created right now. Please try again.')
    }

    const emailSent = await requestPasswordRecovery(email).then(() => true, () => false)
    return json({ student: { id: record.id, name, email, schoolId }, emailSent }, 201)
  } catch (error) {
    return failure(error)
  }
}
