# Test log: integration, n8n and tunnel

Manual tests run by the project author. For the automated tests, see the README ("Automated tests").

**Environment:** n8n 3.5.8 (self-hosted, Docker) · Mailpit · Caddy · Convex dev deployment · Windows 11 + Docker Desktop
**Dates:** 14–19 December 2026

---

## Part 1: n8n workflows (14–15 Dec, Cloudflare quick tunnel)

### Before building the workflows

| Check | Result |
|---|---|
| n8n Code node can read `$env` and use `crypto` | Passed: `envReadable: true`, HMAC-SHA256 gave a 64-char hex string |
| SMTP credential | Host `mailpit`, port `1025`, SSL/TLS off, no auth; named `Mailpit SMTP` |
| Tunnel exposes only webhooks | `/` → **404**, `/signin` → **404**, `/rest/settings` → **404**. The n8n editor is not reachable through the tunnel. |
| Unsigned POST to the Notify webhook | **401** (response carried `Via: 1.1 Caddy`) |

### Workflows built

| Workflow | Notes |
|---|---|
| `LendLoop – Error handler` | Must be **published** in n8n 3.x before other workflows can select it as their error workflow. A sample Error Trigger event produced an alert in Mailpit. |
| `LendLoop – Notify` | Webhook → verify signature → 401 or `{"ok":true}` → remove repeated eventIds → build message → Send Email (3 tries, 5s apart). Error workflow set. |
| `LendLoop – Overdue reminders` | Workflow timezone is UTC, so the 09:00 schedule means 09:00 UTC. The overdue endpoint returned the fields `loanId`, `firstName`, `email`, `toolName`, `endDate`, `daysOverdue`. |

### Configuration problems found and fixed

| Problem | What we saw | Fix |
|---|---|---|
| `N8N_TO_CONVEX_SECRET` not set in Convex | `/n8n/overdue` → **500** `{"error":"server not configured"}` | Set it with `npx convex env set` |
| `CONVEX_TO_N8N_SECRET` not set in Convex | `outbox.deliver` returned early; events stayed `pending` and nothing was lost | Set it with `npx convex env set` |
| Quick tunnel lost after a network drop | `cloudflared` repeated `Tunnel not found`. Convex logged "Could not reach n8n". | Restart gave a new URL, which had to be copied into Convex. This led to the ngrok option in Part 2. |
| One-off `ECONNREFUSED` to `convex.site` | One HTTP Request failed | The node's next try worked |

### Results

| # | Test | Steps | Expected | Result |
|---|---|---|---|---|
| 1 | Queued events after an outage | 2 events reached `attempts: 4` while the tunnel was down. After the fix, `outbox:deliver` was run for each. | Both delivered, nothing lost | **Passed:** both `sent`, both emails arrived |
| 2 | Full loan flow | User A requested a tool from user B; B approved it, then marked it returned | Lender gets "New request"; borrower gets "Request approved" and then "Loan closed" | **Passed:** all 3 emails arrived within about a minute |
| 3 | Signature and duplicates | `node web/scripts/send-test-event.mjs <webhookUrl>` | 200, 200, 401, and exactly **one** email | **Passed** |
| 4 | Overdue reminder | An approved loan's `endDate` set in the past, then the workflow run twice | Run 1: one email and one `reminders` row. Run 2: no email, no new row. | **Passed:** run 1 returned `{"created": true}` with `sent` and `attempts: 1`; run 2 found no overdue items and the row count stayed 1 |
| 5a | Mail server down, then back | `docker compose stop mailpit`, run the workflow, then `docker compose start mailpit` and run it again | First run records `failed`; the next run sends and updates the **same** row | **Passed:** `ENOTFOUND mailpit` was recorded as `failed` (`attempts: 1`). After the restart: `{"created": false}`, the same row became `sent` with `attempts: 2` |
| 5b | Error workflow alert | Fetch URL temporarily changed to `/n8n/overdue-wrong`, with the schedule set to every minute | Admin alert email with no personal data | **Passed:** "Workflow failed: LendLoop – Overdue reminders", failed node `Fetch overdue loans`. No loan data or addresses. |
| 6 | Scheduled run without manual help | The workflow left published overnight | The 09:00 UTC run reminds the seeded overdue loan | **Passed:** the seeded overdue loan shows "sent 2026-12-15" in Admin → Loans → Reminder |

---

## Part 2: ngrok tunnel and final checks (19 Dec)

| # | Test | Expected | Result |
|---|---|---|---|
| 7 | ngrok starts with the static domain | "started tunnel … url=https://<domain>"; inspector port 4040 not published | **Passed** |
| 8 | Unsigned POST through ngrok | 401 from Caddy, no ngrok warning page | **Passed:** 401, `Via: 1.1 Caddy` |
| 9 | Editor/API not public | `/rest/settings` → 404 | **Passed:** 404, `Server: Caddy` |
| 10 | Signature and duplicates through ngrok | 200 / 200 / 401 and one email | **Passed** |
| 11 | Real request through ngrok | Lender email arrives; Convex marks the event sent only after n8n replies `{"ok":true}` | **Passed:** email delivered; Admin → Notifications showed Pending 0 / Sent 6 / Failed 0 |
| 12 | Reconnect after a network drop | Same URL works again once back online | **Passed:** Wi-Fi off for about 30 s; the same URL then answered an unsigned POST with 401 |
| 13 | Admin "Retry failed" | A `sent` row edited to `failed` (attempts 5) goes back to `sent` after Retry failed, with **no** second email (n8n drops the repeated eventId) | **Passed:** Sent 5 / Failed 1 changed to Sent 6 / Failed 0, and no new email |
| 14 | Encryption key out of the environment | `keyVisible: false`, `hmacVisible: true`; credential still decrypts | **Passed:** `printenv N8N_ENCRYPTION_KEY` was empty; SMTP credential "Connection tested successfully"; emails still delivered |
| 15 | Export cleanliness | No `pinData`, no personal names or emails, all nodes use `Mailpit SMTP`, attribution off | **Passed** after removing the owner email from `shared[].project.name` |

**Not tested:** the quick tunnel from a fresh IP. It's still throttled on the author's connection; this will be tested from a different network during the fresh-clone test.

---

## Notes and limitations found during testing

1. If the mail server is down, the error alert can't be emailed either. In production, alerts should go through a separate channel.
2. Quick tunnels are temporary: a network drop killed the tunnel twice, and repeated restarts led to HTTP 429 errors and new hostnames that never resolved (NXDOMAIN from Cloudflare's own nameserver). ngrok's static domain survived a drop.
3. ngrok adds an `Ngrok-Agent-Ips` response header showing the developer's public IP. That's acceptable for development; production would use a named tunnel or a real host.
4. In n8n 3.x, the error workflow must be published before other workflows can select it.
5. **Manual runs don't trigger the error workflow** in n8n. To test alerts, use a scheduled or webhook-triggered run.
6. n8n exports include the owner's name and email in `shared[].project.name`, so check every export before committing.
7. To re-test an overdue reminder on the same day, delete that day's `reminders` row **and** clear `lastReminderDate` and `lastReminderStatus` on the loan.