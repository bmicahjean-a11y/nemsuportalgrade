import { sql } from 'drizzle-orm'
import { boolean, check, index, integer, pgTable, serial, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

export const students = pgTable('students', {
  id: serial().primaryKey(),
  schoolId: text('school_id').notNull().unique(),
  identityId: uuid('identity_id').unique(),
  name: text().notNull(),
  email: text().notNull().unique(),
  removedAt: timestamp('removed_at', { withTimezone: true }),
})

export const grades = pgTable('grades', {
  id: serial().primaryKey(),
  studentId: integer('student_id').notNull().references(() => students.id),
  year: integer().notNull(),
  semester: integer().notNull(),
  subject: text().notNull(),
  score: integer().notNull(),
}, (table) => [
  unique().on(table.studentId, table.year, table.semester, table.subject),
  check('grade_score_range', sql`${table.score} between 0 and 100`),
  check('grade_semester_range', sql`${table.semester} in (1, 2)`),
])

export const reviews = pgTable('reviews', {
  id: serial().primaryKey(),
  gradeId: integer('grade_id').notNull().references(() => grades.id),
  message: text().notNull(),
  queuedAt: timestamp('queued_at', { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  completedBy: uuid('completed_by'),
}, (table) => [
  uniqueIndex('one_open_review_per_grade').on(table.gradeId).where(sql`${table.completedAt} is null`),
  index('open_reviews_in_fifo_order').on(table.id).where(sql`${table.completedAt} is null`),
])

export const sessions = pgTable('portal_sessions', {
  digest: text().primaryKey(),
  identityId: uuid('identity_id').notNull(),
  studentId: integer('student_id').references(() => students.id),
  role: text().notNull(),
  admin: boolean('is_admin').default(false).notNull(),
  name: text().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
}, (table) => [index().on(table.expiresAt), index().on(table.studentId)])

export const loginLimits = pgTable('login_limits', {
  key: text().primaryKey(),
  hits: integer().notNull(),
  resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
}, (table) => [index().on(table.resetAt)])

export const approvedTeachers = pgTable('approved_teachers', {
  email: text().primaryKey(),
  approvedBy: uuid('approved_by').notNull(),
  approvedAt: timestamp('approved_at', { withTimezone: true }).defaultNow().notNull(),
})
