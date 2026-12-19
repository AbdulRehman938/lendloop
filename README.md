# LendLoop

LendLoop is a neighborhood tool-lending app. Neighbors list tools they own, others request them for a date range, and the owner approves or declines. Every request and status change emails the other person. A daily job reminds borrowers when a tool is overdue. The web app is Next.js with Clerk sign-in and a Convex backend. Email runs through n8n workflows, and in development Mailpit catches every email.

| Who | Can do |
|---|---|
| Anyone (signed out) | See the names and categories of listed tools on the home page |
| Signed-in user | Browse tools with owner name, condition and description. List, edit and remove their own tools. Request a tool for up to 30 days, and cancel their own pending request. As lender: approve, decline and mark returned. See their listings, their requests and incoming requests, with overdue loans flagged |
| Admin | Everything above, plus: see all listings, all loans (with the latest overdue reminder result for each) and all users. Remove any listing (with a reason). Grant or revoke the "Trusted lender" badge. See notification delivery counts and retry failed notifications |

## Where to look (5-minute tour)

| File | What it shows |
|---|---|
| [web/convex/lib/access.ts](web/convex/lib/access.ts) | The access wrappers every public function uses, and the loan state machine |
| [web/convex/http.ts](web/convex/http.ts), [web/convex/lib/hmac.ts](web/convex/lib/hmac.ts) | The signed endpoints n8n calls, and the HMAC signing and verification |
| [web/convex/outbox.ts](web/convex/outbox.ts) | Reliable delivery to n8n: retries with backoff, cron safety net, admin retry |
| [web/convex/reminders.ts](web/convex/reminders.ts) | The idempotent reminder write-back (one row per loan and day) |
| `web/convex/**/*.test.ts`, `web/src/lib/*.test.ts` | The 75 automated tests |
| [n8n/workflows/](n8n/workflows) | The three workflows: Notify, Overdue reminders, Error handler |
| [docs/security.md](docs/security.md) | Access matrix, signing scheme, secrets, network exposure, data minimisation |

## Tech stack and repository layout

| Part | Technology |
|---|---|
| Web app | Next.js 16 (App Router, TypeScript), Tailwind CSS 4, shadcn/ui |
| Sign-in | Clerk |
| Backend and database | Convex (queries, mutations, scheduled actions, cron, HTTP actions) |
| Automation | n8n 3.5.8, with Mailpit as a fake inbox, Caddy as a path allow-list, and a public tunnel (Cloudflare quick tunnel or ngrok) |
| Tests and CI | Vitest with convex-test; GitHub Actions |

```
web/              Next.js app; Convex functions in web/convex/, test event script in web/scripts/
infra/            docker-compose.yml, Caddyfile and .env.example for n8n, Mailpit, Caddy and the tunnel (cloudflared or ngrok)
n8n/workflows/    Exported n8n workflows: Notify, Overdue reminders, Error handler
docs/             Architecture, security and production notes
.github/workflows CI: lint, typecheck and tests
```

## Quick start

Commands are run from the folder named in each step. Where Windows PowerShell differs, the PowerShell version follows.

1. **Prerequisites:** Node.js 24, Docker Desktop, a Clerk account and a Convex account (both have free tiers).

2. **Clerk.** Create an application, then (menu names may differ slightly):
   - Under **Integrations**, turn on **Convex**. Copy the **Frontend API URL** (`https://<your-app>.clerk.accounts.dev`). This is `CLERK_JWT_ISSUER_DOMAIN`.
   - Under **Sessions → Customize session token**, add these claims. Convex creates each user from them, and sign-in fails with `EMAIL_CLAIM_MISSING` without them.
     ```json
     { "email": "{{user.primary_email_address}}", "email_verified": "{{user.email_verified}}", "name": "{{user.full_name}}" }
     ```
   - Under **API keys**, copy the publishable key and the secret key for step 5.

3. **Install, and create the Convex deployment** (`web/`):
   ```bash
   npm install
   npx convex dev
   ```
   Log in when asked and create a project. This writes `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL` and `NEXT_PUBLIC_CONVEX_SITE_URL` to `web/.env.local`. If it stops because `CLERK_JWT_ISSUER_DOMAIN` is not set, do step 4 in a second terminal, and it carries on. Leave it running: it deploys every change.

4. **Convex environment variables** (`web/`, second terminal). Generate each secret separately, and keep the two secret values for step 6.
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # run twice, once per secret
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
   npx convex env set CONVEX_TO_N8N_SECRET <first secret>
   npx convex env set N8N_TO_CONVEX_SECRET <second secret>
   ```
   `N8N_NOTIFY_WEBHOOK_URL` is set in step 7. Until then, events wait in the outbox, and the app works without email.

5. **`web/.env.local`.** Add the two Clerk keys, as listed in `web/.env.example`. The three Convex values are already there from step 3.

6. **Start the automation stack** (`infra/`):
   ```bash
   cp .env.example .env            # PowerShell: Copy-Item .env.example .env
   ```
   Fill in `infra/.env`:
   - The two secrets from step 4, with the same names.
   - `CONVEX_SITE_URL`: the value of `NEXT_PUBLIC_CONVEX_SITE_URL` from `web/.env.local`.
   - `ADMIN_ALERT_EMAIL`: any address. Mailpit catches it.
   - `COMPOSE_PROFILES`, plus the two `NGROK_*` values for ngrok: see the next section.
   - `N8N_ENCRYPTION_KEY` can stay empty: it isn't passed to n8n, which creates its own key (see the comment in the file).

   Then start the stack:
   ```bash
   docker compose up -d
   ```
   Compose refuses to start if a required value is missing.

7. **Expose the n8n webhook to Convex:** pick an option in the section below, then continue with step 8.

### Exposing the n8n webhook to Convex

Convex runs in the cloud, so it can't call `localhost`. Caddy is the only public entry
point and forwards only `/webhook/*` to n8n; the n8n editor and API return 404.
Choose one option with `COMPOSE_PROFILES` in `infra/.env`:

| Option | Account | URL | Best for |
|---|---|---|---|
| `quicktunnel` (default) | none | random, changes on restart, dies after network drops | a quick review |
| `ngrok` | free ngrok account + free static domain | stable, survives drops | longer sessions, demos |
| *(empty)* | none | no public URL | testing n8n only |

**quicktunnel:** after `docker compose up -d`, get the URL:
- PowerShell: `docker compose logs cloudflared | Select-String -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -AllMatches | % { $_.Matches.Value } | Select -Last 1`
- bash: `docker compose logs cloudflared | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1`

Then, from `web/`: `npx convex env set N8N_NOTIFY_WEBHOOK_URL <url>/webhook/lendloop-notify`.
Repeat after every cloudflared restart. Restarting it many times quickly can get your IP
rate-limited (HTTP 429, or new hostnames that never resolve); if that happens, switch to ngrok.

**ngrok:** set `NGROK_AUTHTOKEN` and `NGROK_DOMAIN` (e.g. your-name.ngrok-free.dev, exactly as shown under Domains), run `docker compose up -d`, and set
`N8N_NOTIFY_WEBHOOK_URL=https://<NGROK_DOMAIN>/webhook/lendloop-notify` once.

**No tunnel:** the app works fully; notification events wait in the outbox
(Admin → Notifications shows them as pending) and are sent once a tunnel is configured.
You can still check the n8n side with
`node web/scripts/send-test-event.mjs http://localhost:5678/webhook/lendloop-notify`
(set `CONVEX_TO_N8N_SECRET` first, as in manual check 3).

**Tunnel status:** the quick tunnel was tested on 14–15 Dec 2026 and can be rate-limited on some connections. The ngrok option was tested on 19 Dec 2026, including reconnecting after a network drop.

**Check the security setup** (any option): an unsigned POST to `<url>/webhook/lendloop-notify`
returns **401**, and `<url>/rest/settings` returns **404**.

8. **n8n**: open http://localhost:5678.
   1. Create the owner account.
   2. Create an SMTP credential named exactly **`Mailpit SMTP`**: host `mailpit`, port `1025`, SSL/TLS off, no user or password.
   3. Import the workflows (`infra/`):
      ```bash
      docker compose exec n8n n8n import:workflow --separate --input=/workflows
      ```
   4. Open each workflow and re-select `Mailpit SMTP` in its Send Email node: **Send alert** (Error handler), **Send notification** (Notify) and **Send reminder** (Overdue reminders).
   5. Publish **LendLoop – Error handler** first, then **LendLoop – Notify** and **LendLoop – Overdue reminders**. With n8n 3.5.8 we observed that the Error handler must be published before other workflows can use it. The other two refer to it by the workflow ID stored in the exported files.

9. **Demo data and the app** (`web/`):
   ```bash
   npm run seed     # 3 demo users (Alice, Bob, Carol), 8 tools, and one loan in each state
   npm run dev      # http://localhost:3000
   ```
   The demo users can't sign in: they exist to fill the lists. `npm run seed:clear` removes them and everything linked to them.

10. **Make yourself admin.** Sign in once first, so your user exists. Then, from `web/`:
    ```bash
    npx convex run users:promoteToAdmin '{"email":"you@example.com"}'
    # Windows PowerShell 5.1 removes the inner quotes, so escape them:
    npx convex run users:promoteToAdmin '{\"email\":\"you@example.com\"}'
    ```
    Reload the app, and an **Admin** link appears.

Emails appear in Mailpit at http://localhost:8025.

## Environment variables

| Variable | Set in | Purpose |
|---|---|---|
| `CONVEX_DEPLOYMENT` | `web/.env.local` (written by `npx convex dev`) | Which deployment the Convex CLI uses |
| `NEXT_PUBLIC_CONVEX_URL` | `web/.env.local` | Convex URL the browser connects to (`.convex.cloud`) |
| `NEXT_PUBLIC_CONVEX_SITE_URL` | `web/.env.local` (written by `npx convex dev`) | The HTTP actions URL (`.convex.site`). Not read by the app: it is only the value to copy into `CONVEX_SITE_URL` in `infra/.env` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `web/.env.local` | Clerk key for the browser |
| `CLERK_SECRET_KEY` | `web/.env.local` | **Secret.** Clerk key for the server (`proxy.ts`) |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex (`npx convex env set`) | The only token issuer Convex accepts (`convex/auth.config.ts`) |
| `CONVEX_TO_N8N_SECRET` | Convex **and** n8n container (`infra/.env`) | **Secret.** Convex signs events with it; the Notify workflow verifies them |
| `N8N_TO_CONVEX_SECRET` | Convex **and** n8n container (`infra/.env`) | **Secret.** n8n signs its calls to Convex with it; `convex/http.ts` verifies them |
| `N8N_NOTIFY_WEBHOOK_URL` | Convex | Where Convex sends events: the tunnel URL plus `/webhook/lendloop-notify` |
| `COMPOSE_PROFILES` | `infra/.env` | Which tunnel Compose starts: `quicktunnel`, `ngrok`, or empty for none |
| `NGROK_AUTHTOKEN` | `infra/.env` | **Secret.** ngrok account token; only for the `ngrok` profile |
| `NGROK_DOMAIN` | `infra/.env` | Your free ngrok static domain, e.g. your-name.ngrok-free.dev, exactly as shown under Domains; only for the `ngrok` profile |
| `N8N_ENCRYPTION_KEY` | `infra/.env` only, optional | **Secret.** Not passed to the container: n8n keeps its own key in the `n8n_data` volume, out of reach of `$env`. Keep a copy here only as a backup |
| `CONVEX_SITE_URL` | n8n container (`infra/.env`) | Base URL for the Overdue reminders workflow's calls to Convex |
| `ADMIN_ALERT_EMAIL` | n8n container (`infra/.env`) | Where the Error handler sends failure alerts |
| SMTP host, port, login | n8n credential `Mailpit SMTP` | Mail server for all three workflows. Not an environment variable |

`infra/docker-compose.yml` also sets fixed n8n settings, each explained by a comment: UTC time zone, environment access for workflows, `crypto` as the only module Code nodes may load, and run history pruning.

## How to verify

### Automated tests

`npm test` in `web/` runs 75 tests. CI runs lint, `next typegen`, `tsc` and the tests on every push and pull request. It skips `next build`, which needs real Clerk and Convex keys.

| File | Tests | Covers |
|---|---|---|
| `convex/access.test.ts` | 18 | Who may call each function; loan state machine; overlaps; data visible to other users |
| `convex/lib/hmac.test.ts` | 14 | Signing and verification, tampering, timestamp window, malformed headers |
| `convex/outbox.test.ts` | 15 | Delivery, rejecting replies other than `{"ok": true}`, payload contents, recipients, retries and backoff, timeout, safe errors, cron, admin retry |
| `convex/http.test.ts` | 11 | Signed endpoints: bad or missing signatures, missing secret, body checks |
| `convex/reminders.test.ts` | 7 | Overdue selection, idempotent write-back, "sent" is final |
| `convex/seed.test.ts` | 4 | Seed is idempotent, creates no events, and `clear` removes only seed data |
| `src/lib/watchConnection.test.ts` | 4 | The "Can't reach the server" message timing |
| `src/lib/convexClient.test.ts` | 2 | Sign-out order that prevents `UNAUTHENTICATED` errors |

### Manual checks

Full details are in [docs/phase4-test-log.md](docs/phase4-test-log.md): n8n 3.5.8, Mailpit, Caddy and a Convex dev deployment, 14–19 Dec 2026. Rows 1–6 used the Cloudflare quick tunnel, rows 7–15 the ngrok profile.

| # | Test | Steps | Expected | Result |
|---|---|---|---|---|
| A | Signed-out visitor | Open `/app` while signed out | Redirected to sign-in | Passed (19 Dec 2026). Automated: `access.test.ts` › signed-out visitors can't call any userQuery function |
| B | Overlapping dates | Request dates that overlap an approved loan | Friendly error: "This tool is already booked for some of those dates." | Passed (19 Dec 2026). Automated: `access.test.ts` › rejects dates that overlap an approved loan, even by one day |
| C | Non-admin opens Admin | Open `/app/admin` as a user who isn't an admin | "You don't have access", with no `FORBIDDEN` errors in the logs, because the page sends no admin queries | Passed (19 Dec 2026). Automated: `access.test.ts` › a non-admin can't remove someone else's tool, list all loans or set Trusted |
| 1 | Queued events after an outage | With the tunnel down, events retry (2 reached `attempts: 4`); then fix the tunnel and deliver them | Both delivered, nothing lost | Passed: both `sent`, both emails arrived |
| 2 | Full loan flow | User A requests B's tool; B approves it, then marks it returned | Lender gets "New request"; borrower gets "Request approved", then "Loan closed" | Passed: all 3 emails within about a minute |
| 3 | Signature and duplicates | From `web/`: `CONVEX_TO_N8N_SECRET=<secret> node scripts/send-test-event.mjs <webhookUrl>`<br>PowerShell: `$env:CONVEX_TO_N8N_SECRET="<secret>"; node scripts/send-test-event.mjs <webhookUrl>` | 200, 200, 401, and exactly one email | Passed |
| 4 | Overdue reminder | Set an approved loan's `endDate` in the past; run **LendLoop – Overdue reminders** twice | Run 1: one email and one `reminders` row. Run 2: no email, no new row | Passed: run 1 `{"created": true}`, `sent`, `attempts: 1`; run 2 found nothing |
| 5a | Mail server down, then back | `docker compose stop mailpit`, run the workflow; `docker compose start mailpit`, run it again | First run records `failed`; the next run sends and updates the same row | Passed: `failed` with `attempts: 1`, then `{"created": false}` and the same row `sent` with `attempts: 2` |
| 5b | Error workflow alert | Point the fetch URL at `/n8n/overdue-wrong` and let the schedule run it | Admin alert with no personal data | Passed: "Workflow failed: LendLoop – Overdue reminders", node `Fetch overdue loans`, no loan data or addresses |
| 6 | Scheduled run | Leave the workflow published overnight | The 09:00 UTC run reminds the seeded overdue loan | Passed: **Admin → Loans → Reminder** shows "sent 2026-12-15" |
| 7 | ngrok starts | `COMPOSE_PROFILES=ngrok`, `docker compose up -d` | Tunnel starts on the static domain; port 4040 not published | Passed |
| 8 | Unsigned POST through ngrok | `curl -i -X POST https://<domain>/webhook/lendloop-notify` | 401 from Caddy, no ngrok warning page | Passed: 401, `Via: 1.1 Caddy` |
| 9 | Editor and API not public | `curl -i https://<domain>/rest/settings` | 404 | Passed: 404, `Server: Caddy` |
| 10 | Signature and duplicates through ngrok | Row 3 with the ngrok URL | 200 / 200 / 401 and one email | Passed |
| 11 | Real request through ngrok | Request a tool | Lender email arrives; the event is marked sent only after n8n replies `{"ok": true}` | Passed: Pending 0 / Sent 6 / Failed 0 |
| 12 | Reconnect after a network drop | Wi-Fi off for about 30 s, then on | The same URL works again | Passed: unsigned POST answered 401 |
| 13 | Retry failed | Edit a `sent` outbox row to `state: failed`, `attempts: 5`; click **Admin → Notifications → Retry failed** | The row becomes `sent` with no second email, because n8n drops the repeated eventId | Passed: Sent 5 / Failed 1 → Sent 6 / Failed 0, no new email |
| 14 | Encryption key not in the environment | `docker compose exec n8n printenv N8N_ENCRYPTION_KEY` | Empty; the SMTP credential still works | Passed: empty, "Connection tested successfully", emails delivered |
| 15 | Clean workflow exports | Inspect the three JSON files | No pinned data, names or emails; `Mailpit SMTP` everywhere; attribution off | Passed |

**To re-test the overdue reminder on the same day,** delete that day's `reminders` row **and** clear `lastReminderDate` and `lastReminderStatus` on the loan, in the Convex dashboard.

## Documentation

- [docs/architecture.md](docs/architecture.md): diagrams of the system, loan states and both email flows, plus the design decisions.
- [docs/security.md](docs/security.md): access control, signed webhooks, idempotency, secrets, network exposure and data minimisation.
- [docs/production.md](docs/production.md): what I'd change for production.

## Known limitations

- **Quick tunnels are temporary and can be rate-limited.** The URL changes whenever `cloudflared` restarts, so `N8N_NOTIFY_WEBHOOK_URL` must be set again. In testing, a network drop killed the tunnel twice (the logs then show `Tunnel not found`), and repeated restarts led to HTTP 429 errors and hostnames that never resolved. Use the `ngrok` profile for a stable URL.
- **"Today" is the UTC date**, for the request date rules, "overdue" and the reminder job (09:00 UTC). Near midnight this can differ from the user's local date.
- **Every list is capped at 200 rows** (`LIST_LIMIT`). There is no pagination yet, and the admin notification counts show "200+".
- **Manual runs don't trigger the error workflow** (observed with n8n 3.5.8). Use a scheduled or webhook-triggered run to test alerts; clicking **Execute workflow** shows errors in the editor instead.
- **Alerts use the same SMTP credential as notifications.** If the mail server is down, the alert about it can't be sent either. The failed runs still appear under n8n → Executions.

## About this submission

AI coding assistants were used during development. The architecture, security design, testing and verification are my own work.
