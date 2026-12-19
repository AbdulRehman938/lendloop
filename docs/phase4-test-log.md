# Phase 4 test log

Manual checks of the integration (Convex → tunnel → Caddy → n8n → Mailpit) on the developer's machine. The automated tests are listed in the README.

## Tunnel: ngrok (19 Dec 2026)

Setup: `COMPOSE_PROFILES=ngrok` with a free static domain. `N8N_NOTIFY_WEBHOOK_URL` was set to the ngrok domain plus `/webhook/lendloop-notify`.

| Test | Result | Notes |
|---|---|---|
| Unsigned POST to `<ngrok-url>/webhook/lendloop-notify` | **Pass** | 401, answered via Caddy. No ngrok browser warning page |
| `<ngrok-url>/rest/settings` | **Pass** | 404 from Caddy |
| ngrok inspector port 4040 | **Pass** | Not published on the host |
| `web/scripts/send-test-event.mjs` through ngrok | **Pass** | 200 / 200 / 401, and exactly one email in Mailpit |
| Real loan request | **Pass** | Email delivered. Admin → Notifications showed Sent 6 / Failed 0 |
| Delivery check (2xx **and** `{"ok": true}`) | **Pass** | Worked on a real delivery: the event was marked sent |
| Reconnect after a network drop | **Pass** | Wi-Fi off for about 30 s. ngrok logged `failed to reconnect session … no such host` while offline; afterwards the same URL answered 401 via Caddy |
| Retry failed | **Pass** | A `sent` outbox row was edited to `failed` with `attempts` 5, and Admin showed Failed 1. After **Retry failed** the row went back to `sent`, Admin showed Sent 6 / Failed 0, and no second email arrived: n8n dropped the repeated eventId |
| Quick tunnel from a fresh IP | **Not tested** | |

### Workflow exports (19 Dec 2026)

The three workflows were re-exported after:
- re-selecting `Mailpit SMTP` in every Send Email node;
- turning off "Append n8n Attribution";
- renaming the n8n user to "LendLoop Owner", and stripping the owner email from `shared[].project.name`.

Checked in the files:
- all three reference `Mailpit SMTP`;
- each Send Email node has `appendAttribution: false`;
- there is no pinned data;
- the only email address left is `lendloop@localhost.test`.
