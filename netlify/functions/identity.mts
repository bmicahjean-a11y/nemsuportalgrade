import type { UserSignupEvent } from '@netlify/types'
import { eq } from 'drizzle-orm'
import { database } from '../../db/index.js'
import { students } from '../../db/schema.js'

// Teachers are added by inviting them from the Netlify Identity dashboard.
// When an invited person accepts and sets a password, grant the server-controlled
// `teacher` role so they can sign in without a separate role-editing step.
// Self-registered users and student accounts never receive the role here.
export default {
  async userSignup(event: UserSignupEvent) {
    const { user } = event
    if (!user.invitedAt || !user.email) return

    try {
      const [student] = await database().select({ id: students.id }).from(students)
        .where(eq(students.email, user.email.trim().toLowerCase())).limit(1)
      if (student) return
    } catch {
      console.error('Teacher role assignment skipped: student lookup failed.')
      return
    }

    const appMetadata = user.appMetadata ?? {}
    const roles = Array.isArray(appMetadata.roles) ? appMetadata.roles.filter((role) => typeof role === 'string') : []
    if (roles.includes('teacher')) return

    return {
      user: {
        ...user,
        appMetadata: { ...appMetadata, roles: [...roles, 'teacher'] },
      },
    }
  },
}
