# Architecture

## System

```mermaid
flowchart LR
  browser[Browser]
  next["Next.js app with proxy.ts"]
  clerk[Clerk]
  subgraph convex[Convex]
    fns["Queries and mutations, behind access wrappers"]
    db[("Tables: users, tools, loans, outbox, reminders")]
    deliver["outbox.deliver action and 15-min cron"]
    http["HTTP actions /n8n/overdue and /n8n/reminder-status"]
  end
  subgraph docker["Docker on the developer's machine"]
    cf["cloudflared or ngrok, one by Compose profile"]
    caddy["Caddy, forwards /webhook/* only"]
    n8n[n8n]
    mailpit["Mailpit fake inbox"]
  end

  browser -- pages --> next
  browser -- sign-in --> clerk
  browser -- "WebSocket + Clerk JWT" --> fns
  next -- "redirects signed-out visitors" --> clerk
  fns --> db
  fns -- "same transaction: outbox row and scheduled delivery" --> deliver
  deliver -- "signed POST over HTTPS" --> cf --> caddy --> n8n
  n8n -- "signed POST" --> http --> db
  n8n -- "SMTP :1025" --> mailpit
```

The browser talks to Convex directly over a WebSocket and sends the Clerk token with it. Next.js serves the pages. Its `proxy.ts` only redirects signed-out visitors away from `/app`; every access rule lives in the Convex functions. n8n is never called by the browser. Convex reaches it through the tunnel, and it calls Convex back on two signed HTTP routes.

## Loan state machine

```mermaid
stateDiagram-v2
  [*] --> pending: borrower requests
  pending --> approved: lender approves
  pending --> declined: lender declines, or the tool is removed
  pending --> cancelled: borrower cancels
  approved --> returned: lender marks returned
  declined --> [*]
  cancelled --> [*]
  returned --> [*]

  note right of approved
    "Overdue" is not a state:
    approved and endDate < today (UTC)
  end note
```

Every status change goes through `changeLoanStatus()` (`convex/lib/loans.ts`). It calls `assertTransition()`, which rejects any move not shown above, then records the time and queues an event. Approval adds three more checks:
- the dates haven't passed;
- the tool isn't overdue on another loan;
- the dates don't overlap an approved loan.

## Notification flow

```mermaid
sequenceDiagram
  autonumber
  participant U as Browser
  participant M as Convex mutation
  participant D as outbox.deliver action
  participant N as n8n Notify
  participant S as Mailpit SMTP
  participant E as n8n Error handler

  U->>M: e.g. loans.decide(approved)
  Note over M: One transaction holds the loan patch, the outbox row (IDs only) and the scheduled delivery. A rollback cancels all three.
  M-->>U: ok
  M->>D: runs after commit
  D->>D: buildPayload looks up tool name, recipient's first name and email
  D->>N: signed POST /webhook/lendloop-notify, 10 s timeout
  N->>N: Verify signature over raw body, timestamp within 5 min
  alt invalid, stale or not JSON
    N-->>D: 401
    D->>D: recordFailure schedules a retry after 30 s, 2 min, 10 min, 1 h, then failed after 5 attempts
  else valid
    N-->>D: 200 {"ok": true}
    D->>D: markSent, only for 2xx with {"ok": true}
    N->>N: Skip seen events (by eventId)
    N->>S: Send notification, up to 3 tries 5 s apart
    opt still failing after retries
      N->>E: run fails, Error handler starts
      E->>S: alert to ADMIN_ALERT_EMAIL
    end
  end
```

**Trade-off: n8n replies before it sends the email.** The Notify workflow answers `{"ok": true}` as soon as the signature is valid, so Convex marks the event sent and never resends it. If the email then fails, n8n retries the Send Email node (3 tries, 5 s apart, as configured and observed with n8n 3.5.8) and then runs the Error handler, which alerts the admin. The reply stays fast and independent of the mail server, but a lost email is only reported, not redelivered. Writing each email's delivery status back to Convex would close this gap (see [production.md](production.md)).

| Event | Recipient |
|---|---|
| `loan.created` | Lender |
| `loan.status_changed` to `cancelled` | Lender |
| `loan.status_changed` to `approved`, `declined` or `returned` | Borrower |

Each email goes to the person who didn't act. Removing a tool declines its pending requests, so those borrowers get a "declined" email.

## Overdue reminder flow

```mermaid
sequenceDiagram
  autonumber
  participant T as n8n schedule, daily 9am UTC
  participant W as n8n Overdue reminders
  participant H as Convex HTTP actions
  participant DB as Convex tables
  participant S as Mailpit SMTP

  T->>W: start
  W->>H: signed POST /n8n/overdue with today
  H->>DB: approved loans with endDate before today, skipping those already reminded today
  H-->>W: items: loanId, firstName, email, toolName, endDate, daysOverdue
  loop one item per loan
    W->>S: Send reminder, retried 5 s apart
    alt sent
      W->>W: status = "sent"
    else failed after retries
      W->>W: status = "failed", run continues on the error output
    end
    W->>H: signed POST /n8n/reminder-status with loanId, reminderDate, status, executionId
    H->>DB: recordStatus upserts the reminders row for loan and day, and updates the loan summary
    H-->>W: created true or false
  end
```

The write-back can be repeated safely. A second call for the same loan and day updates the existing row and adds to its attempt count, rather than inserting another. Once a row is `sent`, a later `failed` changes nothing. A loan with a `failed` reminder is offered again on the next run, including later the same day.

## Design decisions

**One table for requests and loans.** A request and a loan are the same row at different stages, told apart by `status`. The state machine is one small table in `convex/lib/access.ts`, and approving a request needs no copy to another table. The indexes match the screens: `by_borrower` for My requests, `by_lender_status` for Incoming, and `by_tool_status` for overlap checks.

**Overdue is calculated, not stored.** A loan is overdue when `status === "approved" && endDate < todayUTC()`. A stored flag would need a job to set it every midnight, and would be wrong whenever that job ran late. The calculation happens in the loan queries, in the reminder query (through the `by_status_endDate` index), and in the check that blocks approval.

**Dates are ISO strings.** `startDate` and `endDate` are `"YYYY-MM-DD"` calendar days, not timestamps. They sort correctly as strings, so range checks are plain string comparisons, and a day can't shift with time zones. `isIsoDate` rejects impossible days such as `2026-02-30`. "Today" is always the UTC date, in Convex and in n8n.

**Transactional outbox.** A mutation writes the loan change and an outbox row in the same transaction, and schedules the delivery in it too. Convex runs scheduled functions only if the transaction commits. So n8n never hears about a change that was rolled back, and a change is never saved without its event. The outbox row holds IDs and the status only. The recipient's name and email are looked up when the event is sent, so personal data isn't copied into a queue.

**Who retries what:**

| Step | Retried by | How | When it gives up |
|---|---|---|---|
| Convex → n8n event | Convex (`outbox.ts`) | 5 attempts: retries after 30 s, 2 min, 10 min and 1 h, each with a 10 s timeout | Row becomes `failed`. An admin clicks **Retry failed** |
| Delivery lost (action crashed, or webhook URL not set) | Convex cron, every 15 min | Re-schedules `pending` rows older than 5 min that have no retry due | Same as above |
| Notification email | n8n **Send notification** node | 3 tries, 5 s apart | The run fails, and the Error handler alerts the admin. Convex already got `{"ok": true}`, so it won't resend (the trade-off above) |
| Fetching overdue loans | n8n **Fetch overdue loans** node | Node retry, 5 s apart | Run fails → alert |
| Reminder email | n8n **Send reminder** node | Node retry, 5 s apart | Recorded as `failed`; the next run offers the loan again |
| Reminder write-back | n8n **Write back status** node | Node retry, 5 s apart | Run fails → alert. Safe to repeat |
| Duplicate deliveries | n8n **Skip seen events** | Drops an `eventId` it has already seen | n/a |

Delivery from Convex is at least once. If n8n answers but the response is lost, Convex sends the event again with the same `eventId`, and n8n drops it.
