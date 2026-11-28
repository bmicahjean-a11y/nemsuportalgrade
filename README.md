# NEMSU Portal Grade

Students sign in with their school ID, view grades by school year and semester, and request grade reviews. Teachers sign in with their approved account email, create or remove student accounts, enter grades, and process review requests. The administrator can also manage teacher accounts in the portal.

## Getting started

### Basic account signup

Anyone can select **Create a basic account** and verify their email without school approval. Basic accounts cannot access grades or staff tools. Identity registration must be open, with email confirmation enabled.

### Administrator setup and sign-in

1. For first-time setup, open Manage and search for 'environment variables'. Set `PORTAL_ADMIN_EMAIL` to an email you control that is not already registered in the portal. Set `PORTAL_ADMIN_PASSWORD` to a strong, unique password. Make both variables available to Functions in the deploy context where you are setting up the account, then deploy the site.
2. On the portal sign-in page, select **Administrator sign-in** and enter the configured email and password. The portal creates the administrator account on first use, then signs you in. If the account already exists, sign in with its current password instead. You can remove the setup variables and redeploy after confirming access; this does not remove the account. Use **Forgot password?** if you need to reset the password later.
3. In **Teachers**, select **Add teacher**, enter the teacher's full name and email address (Gmail is accepted), and choose a password of at least 8 characters. The new account appears in the list and can sign in on the **Teacher** tab immediately. Share the password privately; the portal does not email it. The teacher can use **Forgot password?** to set a password only they know.

### Teacher and student access

As an alternative to creating a teacher account in the portal, open Manage and search for 'Identity' to invite the teacher's email address. When they accept the invitation and set a password, the portal grants the `teacher` role automatically. Public signups do not receive a staff role.

Only invited accounts receive the role automatically. People who register on their own and student accounts never get it. To revoke a teacher's access, remove the `teacher` role from their Identity record or delete the user. A teacher who accepted an invitation before this feature existed may still need the role added by hand.

In the portal, an approved teacher can add a student using their school ID, name, and school-record email. If a basic account has already verified that email, this links the account to the new student record. Otherwise a newly created student account receives a password setup link. If delivery fails, the student can request a link via **Forgot password?**. Students use their school ID to sign in and can only access their own records.

Removing a student takes them off the active roster and revokes their portal access immediately. Academic records are retained. Staff sessions last up to four hours; removing a teacher's Identity role prevents new sessions, not existing ones.

## Queue in and queue out

When a student requests a review, the portal adds the request to the tail of a first-in, first-out (FIFO) queue. A teacher can mark only the oldest waiting request as reviewed, which removes it from the active queue. Students can see their own completed requests. An existing open request prevents duplicate submissions for the same grade, and requests belonging to archived students are omitted from the active queue.

## Development

The portal uses React and Vite in the browser, Netlify Server for the portal API, Netlify Identity for passwords and account provisioning, and Netlify Database (Postgres) with Drizzle ORM for persistent records.

Use Node.js 24+ and Netlify CLI 27.17.0+. In a linked checkout, install dependencies with `npm ci` and run `npm run dev` to open the portal on port 8889. Exercise real Identity invitation, recovery, and sign-in flows on a deployed Netlify URL rather than a standalone Vite server. Use test accounts and records in previews.

Update `db/schema.ts` and run `npm run db:generate -- --name <migration_name>` to generate migrations. Netlify applies the committed migrations as part of deployment.
