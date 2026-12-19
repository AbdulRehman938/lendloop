Phase 5a is done, along with the connection message and the shorter wait. Lint, typecheck and build pass, and so do all 72 tests (8 new). Nothing is committed.

## Correction: Secure DNS isn't the cause
**Turn "Use secure DNS" back on if you switched it off.** I retested by alternating the settings, and Chrome both failed and connected with Secure DNS on and off. What I can say is that Chrome's connection to Convex gets reset in bursts on your network, while Node connected every time. I don't know the cause. Trying a phone hotspot would show whether it's your network.

## Connection changes
- **Message:** after 5 seconds without a connection, every page shows "Can't reach the server. Retrying…", and it goes away on reconnect. I saw it appear in Chrome during a failure, and stay hidden on a normal load.
- **Shorter wait:** signed-in pages now use the profile `ensureUser` returns instead of also waiting for `me`. I haven't tested this signed in, so please sign in once to check.

## Phase 5a
- **n8n:** pinned to 3.5.8, the version you're already running.
- **Seed data:** 3 users, 8 tools and 5 loans. I tested it only in the test suite, not on your Convex deployment.
- **CI:** I added one step you didn't list, `npx next typegen`. Without it, `tsc` fails on a fresh checkout because Next.js's route types aren't committed. I ran the CI commands in a clean Linux container, but the workflow hasn't run on GitHub yet.

## Before you seed
- **The overdue loan can still trigger an email.** Seeding creates no outbox events, but your n8n overdue workflow will find that loan and email `carol@example.test`. With Mailpit that makes a handy demo; with real SMTP it would bounce.
- **`seed:clear` also deletes requests real users made on seeded tools.** Otherwise they would point to tools that no longer exist.

Run `npx convex dev` first so the new functions are deployed, then `npm run seed`.

## Files
**New**
- `.github/workflows/ci.yml`
- `web/.env.example`
- `web/convex/`: `seed.ts`, `seed.test.ts`
- `web/src/`: `components/ConnectionNotice.tsx`, `lib/watchConnection.ts`, `lib/watchConnection.test.ts`

**Changed**
- `infra/docker-compose.yml`
- `web/package.json`
- `web/convex/_generated/api.d.ts`
- `web/src/`: `app/layout.tsx`, `components/ViewerProvider.tsx`