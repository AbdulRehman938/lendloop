# LendLoop – take-home for Fluence International
Neighborhood tool-lending app. Graded on: code clarity, security, usability, integration reliability, docs.

## Stack
- web/: Next.js (App Router, TS, Tailwind, src/), Clerk auth, Convex backend in web/convex/
- infra/: docker-compose (n8n, Mailpit, cloudflared tunnel)
- n8n/workflows/: exported workflow JSON

## Rules (do not break)
- Access control is enforced in Convex functions, never only in the UI.
- Public functions use userQuery/userMutation/adminQuery/adminMutation from convex/lib/access.ts.
  Only tools.listPublic uses a raw query. Anything n8n touches is internal* and is reached only via a signed httpAction (convex/http.ts).
- Never accept a userId from client args; use ctx.viewer.
- Dates are "YYYY-MM-DD" strings. "Overdue" is derived, never stored.
- Loan status changes go through assertTransition().
- Data minimisation: public page = name+category only; outbox stores IDs only; never expose one user's email to another.
- Secrets only in env vars (Convex env / .env.local / n8n credentials). Never hardcode.
- Keep files small and readable; add a short comment explaining any security decision.
- Next.js 16+ uses proxy.ts instead of middleware.ts. Check the installed version.