# NEMSU Portal Grade

Students sign in with their school ID, view grades by school year and semester, and request grade reviews. Teachers sign in with their approved school email, create or remove student accounts, enter grades, and process review requests.

## Getting started

To add a teacher, open Manage and search for 'Identity', then invite the teacher's school email. When they open the invitation email and set a password, the portal grants them the `teacher` role automatically, and they can sign in on the **Teacher** tab right away. Use invite-only registration for the school so that only invited staff can create accounts.

Only invited accounts receive the role automatically. People who register on their own and student accounts never get it. To revoke a teacher's access, remove the `teacher` role from their Identity record or delete the user. A teacher who accepted an invitation before this feature existed may still need the role added by hand.

In the portal, an approved teacher can add a student using their school ID, name, and registered email. A password setup link is sent to that email. If delivery fails, the student can request a link via **Forgot password?**. Once the password is set, the student uses their school ID rather than email to sign in.

Removing a student takes them off the active roster and revokes their portal access immediately. Academic records are retained. Staff sessions last up to four hours; removing a teacher's Identity role prevents new sessions, not existing ones.

## Queue in and queue out

When a student requests a review, the portal adds the request to the tail of a first-in, first-out (FIFO) queue. A teacher can mark only the oldest waiting request as reviewed, which removes it from the active queue. Students can see their own completed requests. An existing open request prevents duplicate submissions for the same grade, and requests belonging to archived students are omitted from the active queue.

## Development

The portal uses React and Vite in the browser, Netlify Server for the portal API, Netlify Identity for passwords and account provisioning, and Netlify Database (Postgres) with Drizzle ORM for persistent records.

Use Node.js 24+ and Netlify CLI 27.17.0+. In a linked checkout, install dependencies with `npm ci` and run `npm run dev` to open the portal on port 8889. Exercise real Identity invitation, recovery, and sign-in flows on a deployed Netlify URL rather than a standalone Vite server. Use test accounts and records in previews.

Update `db/schema.ts` and run `npm run db:generate -- --name <migration_name>` to generate migrations. Netlify applies the committed migrations as part of deployment.
