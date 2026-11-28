import type { User, UserSignupEvent, UserValidateEvent } from '@netlify/types'
import { eq } from 'drizzle-orm'
import { database } from '../../db/index.js'
import { approvedTeachers, students } from '../../db/schema.js'

// Teachers join in one of two ways:
// - An administrator invites them from the Netlify Identity dashboard.
// - A teacher already in the portal approves their school email, and they create
//   their own account (and password) from the Teacher tab, then confirm their email.
// In both cases the server-controlled `teacher` role is granted here. Student
// accounts and unapproved self-registrations never receive it.

const normalize = (email: string | undefined) => email?.trim().toLowerCase() || ''

async function lookup(email: string) {
  const [[student], [approval]] = await Promise.all([
    database().select({ id: students.id }).from(students).where(eq(students.email, email)).limit(1),
    database().select({ email: approvedTeachers.email }).from(approvedTeachers).where(eq(approvedTeachers.email, email)).limit(1),
  ])
  return { student: Boolean(student), approved: Boolean(approval) }
}

function withTeacherRole(user: User) {
  const appMetadata = user.appMetadata ?? {}
  const roles = Array.isArray(appMetadata.roles) ? appMetadata.roles.filter((role) => typeof role === 'string') : []
  if (roles.includes('teacher')) return undefined
  return { user: { ...user, appMetadata: { ...appMetadata, roles: [...roles, 'teacher'] } } }
}

export default {
  // Runs when someone submits the sign-up form. Only approved teacher emails may register
  // themselves; student records are left alone so teacher-created student accounts work.
  async userValidate(event: UserValidateEvent) {
    const email = normalize(event.user.email)
    if (event.user.invitedAt) return
    if (!email) return event.deny()
    try {
      const { student, approved } = await lookup(email)
      if (!student && !approved) return event.deny()
    } catch {
      console.error('Sign-up check failed: approval lookup unavailable.')
      return event.deny()
    }
  },

  // Runs once the account is created (after the email is confirmed for self sign-ups,
  // or after an invitation is accepted).
  async userSignup(event: UserSignupEvent) {
    const { user } = event
    const email = normalize(user.email)
    if (!email) return

    try {
      const { student, approved } = await lookup(email)
      if (student) return
      if (!user.invitedAt && !approved) return
    } catch {
      console.error('Teacher role assignment skipped: approval lookup failed.')
      return
    }

    return withTeacherRole(user)
  },
}
