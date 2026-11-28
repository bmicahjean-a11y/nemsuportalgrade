# Project guidance

- `src/` contains React views, the shared API client, and styles. `index.html` is the static entry point, and `public/` contains the hand-authored campus and crest artwork.
- `netlify/server/index.ts` owns the portal API. `netlify/functions/create-student.mts` is the narrow exception because Netlify Identity's account creation requires the Functions operator context. Both use `netlify/shared/portal.ts` for server-side sessions, form validation, and permission checks.
- `db/schema.ts` is the source of truth for Drizzle. Store migrations under `netlify/database/migrations/`; generate them when the schema changes and let Netlify apply them at deploy time.
- Keep authorization on the server. A student session comes from a school ID lookup plus a matching Identity account ID. Teacher access requires a server-controlled `teacher` role. Never use client-supplied roles or student IDs to authorize grade access, and never log authentication data or student records.
- Preserve FIFO behavior: queue joins, completions, and student archival share a transaction-level lock. Select the oldest active request by sequence ID, and reject stale completion attempts rather than marking a different request.
- Match the existing conventions: ES modules, single quotes, two-space indentation, semantic form labels, useful keyboard focus states, and clear empty/error states.
