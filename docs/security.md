# Security

## Access control

Every public Convex function is built with one of the wrappers in `convex/lib/access.ts`. The wrapper looks up the caller before the handler runs:

| Wrapper | Check before the handler | `ctx.viewer` |
|---|---|---|
| `userQuery` / `userMutation` | Valid Clerk token **and** an existing `users` row; else `UNAUTHENTICATED` | The caller's `users` row |
| `adminQuery` / `adminMutation` | As above, and `role === "admin"`; else `FORBIDDEN` | The caller's row |
| `identityMutation` | Valid Clerk token only. Used only by `users.ensureUser`, which creates the row | Row or `null` |
| raw `query` | None. Used only by `tools.listPublic` | n/a |

The caller is identified from the verified token (`ctx.auth.getUserIdentity()` → `tokenIdentifier` → `users` row), never from function arguments. No function takes a "current user" ID. The one `userId` argument, in `users.setTrusted`, is the admin's **target**; the acting admin is still `ctx.viewer`. Ownership is checked inside the handler with `assertOwner()` or an explicit comparison.

| Function | Who may call it | Check on the server |
|---|---|---|
| `tools.listPublic` | Anyone | Returns `_id`, `name` and `category` only |
| `tools.list` | Signed-in user | `userQuery`. Owners appear by display name and trusted flag only |
| `tools.mine` | Signed-in user | `userQuery`; reads the `by_owner` index with `ctx.viewer._id` |
| `tools.create` | Signed-in user | `userMutation`; `ownerId` = `ctx.viewer._id` |
| `tools.update` | Tool owner | `assertOwner` (admins can't edit) |
| `tools.remove` | Tool owner, or an admin | `assertOwner` unless admin. An admin must give a reason. An owner can't remove a tool that has an approved loan |
| `loans.request` | Signed-in user, not on their own tool | `OWN_TOOL`; `borrowerId` = `ctx.viewer._id`; `lenderId` copied from the tool |
| `loans.cancel` | The borrower | `borrowerId === ctx.viewer._id`, then `assertTransition` |
| `loans.decide` | The lender (not admins) | `assertOwner(viewer, lenderId)`, then the approval checks and `assertTransition` |
| `loans.markReturned` | The lender | `assertOwner(viewer, lenderId)`, then `assertTransition` |
| `loans.myRequests` / `loans.incoming` | Signed-in user | Index on `borrowerId` / `lenderId` = `ctx.viewer._id` |
| `loans.listAll` | Admin | `adminQuery` |
| `users.ensureUser` | Holder of a valid token | `identityMutation`. Takes no arguments: name and email come from the token. Never changes `role` or `trustedLender` |
| `users.me` | Signed-in user | Own row only |
| `users.listForAdmin` | Admin | `adminQuery`; no emails |
| `users.setTrusted` | Admin | `adminMutation`; records `trustedBy` = `ctx.viewer._id` |
| `outbox.stats` / `outbox.retryFailed` | Admin | `adminQuery` / `adminMutation` |
| `users.promoteToAdmin`, `seed.run`, `seed.clear` | Command line only | `internalMutation`: needs access to the deployment |
| `outbox.deliver`, `buildPayload`, `markSent`, `recordFailure`, `requeueStuck` | Scheduler and cron | `internal*` |
| `reminders.overdueToRemind`, `reminders.recordStatus` | n8n | `internal*`, reached only through the signed routes in `convex/http.ts` |

The UI hides links and buttons the user can't use, but that is a convenience. The same rules are enforced in the functions above, and `convex/access.test.ts` calls the functions directly to check them.

## Authentication

Clerk handles sign-in. The browser sends Clerk's JWT with every Convex call. Convex accepts a token only from the issuer in `CLERK_JWT_ISSUER_DOMAIN`, with audience `convex` (`convex/auth.config.ts`). `ensureUser` refuses tokens without an `email` claim (`EMAIL_CLAIM_MISSING`), and tokens that say the email isn't verified (`EMAIL_UNVERIFIED`). Admin rights can't be granted from the app: `role` is set only by `users:promoteToAdmin`, run from the command line.

## Signed webhooks (HMAC)

Both directions use the same scheme (`convex/lib/hmac.ts`, and Code nodes in n8n):

```
X-LendLoop-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>
```

- **Timestamp and raw body are signed together.** The receiver verifies the exact bytes it received, before parsing JSON. A body changed by even one character, or a new timestamp on an old signature, fails.
- **5-minute window.** A timestamp more than 300 seconds in the past or future is rejected, which limits replay. Within the window, the idempotency rules below handle repeats.
- **Constant-time comparison.** Convex uses `crypto.subtle.verify`; n8n uses `crypto.timingSafeEqual` after a length check.
- **A separate secret for each direction.** `CONVEX_TO_N8N_SECRET` signs Convex → n8n; `N8N_TO_CONVEX_SECRET` signs n8n → Convex. Someone holding one secret can't forge the other direction.
- **Fails closed when the secret is missing:**

  | Where | Missing secret | Result |
  |---|---|---|
  | Convex HTTP routes (`/n8n/*`) | `N8N_TO_CONVEX_SECRET` | **500** "server not configured"; never verifies against an empty key |
  | n8n Notify workflow | `CONVEX_TO_N8N_SECRET` | **401**: the signature check can't pass |
  | n8n Overdue workflow | `N8N_TO_CONVEX_SECRET` | The signing node throws an error, which triggers the Error handler (on scheduled runs) |
  | Convex `outbox.deliver` | `CONVEX_TO_N8N_SECRET` or the webhook URL | Sends nothing; the event stays pending and the cron tries again |

| Route | Direction | On bad signature |
|---|---|---|
| `POST /webhook/lendloop-notify` (n8n) | Convex → n8n | 401, no data |
| `POST /n8n/overdue` (Convex) | n8n → Convex | 401 |
| `POST /n8n/reminder-status` (Convex) | n8n → Convex | 401 |

A valid signature proves who sent a request, not that its content is right. Convex still checks the body's shape (ISO dates, allowed status values, string IDs) and answers 400 otherwise.

## Idempotency

- **Events:** every outbox row has a random `eventId`, sent in the body and in `X-LendLoop-Event-Id`. n8n's **Skip seen events** node drops an `eventId` it has already processed. A redelivered event gets a 200 but no second email.
- **Deliberate trade-off:** n8n replies `{"ok": true}` before it sends the email, so Convex treats the event as delivered and never resends it. A notification email that fails is retried by n8n (3 tries) and then reported to the admin by the Error handler; it is not redelivered from Convex.
- **Reminder write-back:** `recordStatus` keeps one `reminders` row per loan and day (`idempotencyKey = loanId:reminderDate`). A repeat updates that row and adds to `attempts`. This holds under concurrent retries because Convex mutations are serializable transactions: two calls can't both see "no row" and both insert. **`sent` is final**: a later `failed` for the same day changes nothing. A result for an older day doesn't overwrite the loan's newer summary.
- **Seed:** `seed:run` does nothing if `seed|alice` exists.

## Secrets

| Where | What |
|---|---|
| `web/.env.local` (git-ignored) | Clerk keys, Convex URLs |
| Convex deployment variables | Clerk issuer, both HMAC secrets, webhook URL |
| `infra/.env` (git-ignored) | Both HMAC secrets, Convex site URL, alert address, tunnel settings; optionally a backup copy of the n8n encryption key, which is **not** passed to the container |
| `n8n_data` volume | n8n's encryption key (in its config file) |
| n8n credentials (encrypted with that key) | SMTP login |

No secret is in the code or in the exported workflows. Only `*.example` files with placeholders are committed, and the root `.gitignore` blocks `.env` files, keys and n8n data.

**`N8N_BLOCK_ENV_ACCESS_IN_NODE=false` is a deliberate trade-off.** The Code nodes need the HMAC secrets, and n8n's credentials can't be read from a Code node, so the secrets come from `$env`. The cost is that anyone who can edit workflows can read the n8n container's variables. The ones that matter are the two HMAC secrets, `CONVEX_SITE_URL` and `ADMIN_ALERT_EMAIL`, all needed by the workflows; the rest are non-secret n8n settings. The encryption key is deliberately not among them: it isn't passed to the container, and n8n reads it from its data volume. The trade-off is limited by:
- the editor being reachable only on `127.0.0.1`, and never through the tunnel;
- Code nodes being allowed to load only the `crypto` module (`NODE_FUNCTION_ALLOW_BUILTIN=crypto`);
- the SMTP login staying in an encrypted credential, not in the environment.

## Network exposure

| Service | Published on the host | Reachable from the internet |
|---|---|---|
| n8n editor and API | `127.0.0.1:5678` only | No: Caddy answers 404 |
| Mailpit inbox | `127.0.0.1:8025` only | No |
| Mailpit SMTP (1025) | Not published; Docker network only | No |
| Caddy | Not published; only the tunnel talks to it | Through the tunnel, `/webhook/*` and `/webhook-test/*` only |
| cloudflared (`quicktunnel` profile) | No ports. It makes an outbound connection to Cloudflare | Provides the public HTTPS URL |
| ngrok (`ngrok` profile) | No ports. Its inspector (4040), which shows full requests, is deliberately not published | Provides the public HTTPS URL |

Caddy runs with its admin API off and answers 404 to every other path. Before the tunnel existed, I checked the Caddyfile against a stand-in for n8n. `/`, `/rest/login`, `/home/workflows`, `/api/v1/workflows` and `/webhook` answered 404, and so did `..`, `%2e%2e`, `..%2f` and `//` variants of webhook paths. Only `/webhook/…` and `/webhook-test/…` were forwarded. Caddy matches paths without regard to case, so `/WEBHOOK/x` is forwarded too; it still reaches only n8n's webhook handler. The live checks through ngrok (401 for an unsigned webhook call, 404 for `/rest/settings`) are recorded in [phase4-test-log.md](phase4-test-log.md).

**ngrok adds an `Ngrok-Agent-Ips` response header** that shows the developer's public IP address. Caddy can't remove it, because ngrok adds it after the response leaves Caddy. This is acceptable for development; production uses a named tunnel or a real host instead.

Only one tunnel runs at a time, chosen by `COMPOSE_PROFILES`, and both point at Caddy, never straight at n8n. So switching to ngrok changes the public URL but not what it exposes: Caddy still forwards only the webhook paths. With an empty profile, nothing is public, and events wait in the outbox.

`/webhook-test/*` is for development only: n8n serves test URLs there while a workflow is open in the editor. The Caddyfile marks it for removal in production.

## Data minimisation

| Place | Stores or sees |
|---|---|
| Public home page | Tool name and category |
| Other signed-in users | Tools: name, category, condition, description, and the owner's display name and trusted flag. Loans: the other party's display name, and the loan's own fields. **Never an email** (tested) |
| Admin screens | Display names, roles, trusted flags, listing counts, loans with their latest reminder status and date. No emails |
| `outbox` table | IDs, event type, status, delivery state and a short error that the code writes itself (for example "n8n answered HTTP 500"), never a raw error or response body |
| Event payload to n8n | `eventId`, type, time; the loan's ID, status and dates; tool name; the recipient's first name and email. No description, note, or the other person's details |
| Overdue list to n8n | Loan ID, the borrower's first name and email, tool name, end date, days overdue |
| n8n run history | Successful runs aren't saved. Failed runs are kept for 7 days (`EXECUTIONS_DATA_*` in compose) |
| Error alerts | Workflow name, failed node, the first 300 characters of the error message, execution ID |
| Exported workflows | No personal names or emails (the only address is `lendloop@localhost.test`), no pinned data, and "Append n8n Attribution" off. The owner project is named "LendLoop Owner"; credential and project IDs remain |

## Validation and limits

- **Argument types:** Convex validators on every function (IDs, category and condition enums, decision values).
- **Text** (`convex/lib/validate.ts`, also used by the forms):
  - trimmed before checking;
  - tool name 2–60 characters;
  - description up to 500;
  - note up to 280;
  - removal reason 3–200, and required when an admin removes a listing.
- **Dates:**
  - real `YYYY-MM-DD` days only;
  - the start can't be in the past;
  - the end can't be before the start;
  - at most 30 days, counting both ends.
- **Loan rules:**
  - no requests for your own tool;
  - one pending request per borrower and tool;
  - no overlap with an approved loan;
  - no approval once the dates have passed, or while the tool is overdue on another loan.
- **Reads:** every list stops at 200 rows (`LIST_LIMIT`), so one call can't read a whole table.
- **Signed routes:** body shape checked after the signature, with 400 on mismatch.

## Known gaps

- **No rate limiting:** a signed-in user can create many tools or requests.
- **No CSP or other security headers** are set by the Next.js app.
- **Admin actions are not logged**, except `trustedBy` and `trustedAt` on the user, and `removedBy`, `removedAt` and `removalReason` on the tool.
- **The tunnel URL is public.** Anyone who learns it can reach the webhook path, but requests without a valid signature get 401.
- **The duplicate check in n8n keeps a limited history** (n8n's default for the Remove Duplicates node). A redelivery long after the original could get past it.
- **Error alerts include the start of the error message**, which could contain an email address, for example an SMTP "recipient rejected" error.
- **Development Clerk keys:** Clerk's development instances have usage limits and aren't meant for production.
