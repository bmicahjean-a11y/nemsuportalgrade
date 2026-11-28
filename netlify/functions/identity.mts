import type { User, UserSignupEvent } from '@netlify/types'
import { eq } from 'drizzle-orm'
import { database } from '../../db/index.js'
import { students } from '../../db/schema.js'

function withTeacherRole(user: User) {
  const appMetadata = user.appMetadata ?? {}
  const roles = Array.isArray(appMetadata.roles) ? appMetadata.roles.filter((role) => typeof role === 'string') : []
  if (roles.includes('teacher')) return undefined
  return { user: { ...user, appMetadata: { ...appMetadata, roles: [...roles, 'teacher'] } } }
}

export default {
  async userSignup(event: UserSignupEvent) {
    const { user } = event
    const email = user.email?.trim().toLowerCase()
    if (!email || !user.invitedAt) return

    try {
      const [student] = await database().select({ id: students.id }).from(students).where(eq(students.email, email)).limit(1)
      if (student) return
    } catch {
      console.error('Teacher role assignment skipped: roster lookup failed.')
      return
    }

    return withTeacherRole(user)
  },
}
