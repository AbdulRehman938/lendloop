# What I'd change for production

## Infrastructure

- **Replace the tunnel** with a named Cloudflare Tunnel on your own domain, or host n8n on a server behind a reverse proxy with TLS. Restrict the ingress to the webhook path, as Caddy does here. This also removes the `Ngrok-Agent-Ips` header, which shows the developer's public IP in every webhook response, and gives a stable `N8N_NOTIFY_WEBHOOK_URL` that doesn't expire or get rate-limited like a quick tunnel.
- **n8n in queue mode with Postgres** instead of the single container with SQLite, so runs survive restarts and workers can scale. Remove the `/webhook-test/*` route from the Caddyfile.
- **Pinned versions with an upgrade policy.** n8n is pinned to 3.5.8, but `caddy:2`, `axllent/mailpit` and `cloudflare/cloudflared:latest` are not, and `ngrok/ngrok:3` follows a major version. Pin all of them by digest, and upgrade deliberately, with notes on what changed.

## Security

- **Secret rotation with two active keys.** Accept signatures from either of two secrets during a rollover, so a secret can be replaced without downtime.
- **A secrets manager, or n8n external secrets, instead of `$env`.** Then `N8N_BLOCK_ENV_ACCESS_IN_NODE` can go back to `true`, and workflow editors can no longer read the HMAC secrets.
- **Rate limiting** on loan requests and tool creation, per user.
- **Clerk webhooks to create and update users**, instead of `ensureUser` on first sign-in. Name and email changes would arrive even when the user doesn't sign in, and deleted Clerk users could be cleaned up.
- **An audit log of admin actions**: listing removals, Trusted changes, retries and promotions, each with who, when and why.
- **Security headers**: a Content Security Policy, HSTS and frame-ancestors, set in Next.js.

## Reliability

- **Alerts through a separate channel**, such as Slack or PagerDuty, so a mail outage can't hide its own alert.
- **A dead-letter view** for failed outbox events: the error, attempts and time, with retry or discard per event, not only "retry all".
- **Write each email's delivery status back to Convex**, as the overdue reminders already do. A notification email that fails after n8n has replied `{"ok": true}` could then be shown to the admin and retried.
- **Monitoring and dashboards**: outbox backlog and age, delivery error rate, n8n run failures, reminder counts.
- **Auto-expiry of stale pending requests**, declining requests whose start date has passed, so lenders' Incoming lists stay current.

## Product

- **Pagination** (`.paginate()` with `usePaginatedQuery`) instead of the 200-row cap.
- **The user's own time zone** for "today" and for reminder times, instead of UTC.
- **A handover flow**: a way for borrower and lender to arrange pickup without seeing each other's email by default.
- **A real email provider** (such as Postmark or SES) with SPF, DKIM and DMARC on our own domain, plus bounce handling.

## Testing

- **Playwright end-to-end tests** for sign-in, request, approve and return, running against a preview deployment, with `next build` in CI.
- **Contract tests for the n8n payloads.** One shared schema for `EventPayload` and the overdue and write-back bodies, checked on both sides, so a field change in Convex fails a test before it breaks a workflow.
