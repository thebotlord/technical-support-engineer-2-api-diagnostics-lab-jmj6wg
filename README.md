# Technical Support Engineer 2 API Diagnostics Lab

A practice project focused on Technical Support Engineer 2. A local support operations console for reproducing API failures, interpreting evidence, verifying recovery and communicating an outcome. **Practice project: all credentials, traffic, carriers and time are simulated.** These are documented simulator contracts, not production API claims about the company.

## Run and test

Requires Node.js 20 or later. Zero npm dependencies, no build step, no installation required.

```sh
npm start
```

Open http://127.0.0.1:3000. Set `PORT` for another port. The service binds to IPv4 loopback only. Assets are served locally with no external network calls.

```sh
npm test
```

Tests use node:test and actual HTTP services on ephemeral loopback ports. Every server and connection is closed. There is no CI workflow configured.

## Three demo scripts

1. **Restore authentication.** Open Northstar's case and send the default expired credential request. Inspect HTTP 401, response headers and correlation ID. Select the valid lab credential and retry. Observe HTTP 202 with a stable message ID; the failed attempt remains in history. Select both evidence checkboxes, save notes and generate a customer email. Advance delivery to confirm the separate receipt.
2. **Investigate deliverability.** Open Meridian's case. Send with the valid credential on the filtered route. HTTP 202 is acceptance only. Advance delivery to see undelivered and CF-3007. Switch to the standard route, generate a new key, submit and advance again. Attach both requests, record impact and download a carrier escalation with timestamps, message IDs and events.
3. **Reproduce and escalate.** Reset, then open Atlas's case. Submit the quota scenario. Inspect 429, Retry-After: 30 and the disabled retry button. Advance the lab clock thirty seconds, then retry. Switch to timeout reconciliation, which generates a fresh key. Submit and observe 504 after upstream acceptance. Retry the same key and payload: the original message ID returns without duplication. Attach both observations and generate the engineering report; edit reproduction details before downloading.

## Architecture

- `server.js` handles startup; `src/http.js` exports an isolated server factory, routing and the static allowlist.
- `src/simulator.js` owns the deterministic account, clock, requests, messages and delivery events.
- `src/cases.js` validates explicit case transitions and evidence ownership and generates communication templates.
- `public/app.js`, `workspace.js` and `detail.js` coordinate queue, request lifecycle and notebook through browser ES modules. The backend is CommonJS.
- `test/lab.test.js` exercises the real HTTP service, including all three demo flows.

Endpoints: `GET /health`, `GET /api/state`, `POST /api/messages`, `GET /api/messages/:id`, `POST /api/advance`, `POST /api/clock` with integer seconds 1�3600, `POST /api/cases`, `PATCH /api/cases/:id`, `GET /api/export?caseId=�&type=email|chat|phone|carrier|engineering`, and `POST /api/reset`.

Message inputs: caseId, credential (`valid` or `expired`), recipient (`+15550100` plus three digits), route (`standard` or `filtered`), body (1�500 characters), scenario (`auth`, `delivery`, `quota`, `timeout`), and idempotencyKey (3�64 letters, digits, underscores or hyphens).

## Failure-mode table

| Condition | Response or event | Recovery |
| --- | --- | --- |
| Expired credentials | 401 credentials_expired | Select valid lab credential |
| Initial quota gate | 429 with Retry-After | Advance lab clock to retryAt |
| Filtered route | 202 then undelivered / CF-3007 | Compare unaffected route with new key |
| Timeout after acceptance | 504 with stable message ID | Reconcile original key and payload |
| Changed payload on reserved key | 409 idempotency_conflict | Restore original payload or create new key |
| Invalid recipient, route, body or key | 422 with field errors | Correct the named field |
| Invalid JSON / body over 16 KiB | 400 / 413 | Send bounded valid JSON |
| Unknown endpoint / method | 404 / 405 | Use documented local contract |

## Design decisions and simulation boundaries

Acceptance and delivery are independent. The acceptance metric counts HTTP 202 responses, including reconciliations, divided by all recorded attempts. It does not count unique upstream messages. Confirmed deliveries count unique delivered messages. A timeout can create a pending message while retaining its original HTTP 504 response.

Idempotency is scoped to one lab account across cases. Recipient, route and body define the fingerprint. Credential and scenario are diagnostic controls rather than message identity. Only upstream acceptance reserves a key; pre-acceptance failures do not. Conflicting payloads fail with 409. Every request retains its original response and correlation ID.

The clock starts at a fixed timestamp. Quota opens thirty seconds after that initial timestamp; it is a seeded recovery gate rather than a production token bucket. Delivery advancement adds five seconds and processes all pending messages across cases. Latency values are explicitly simulated. There are no real secrets, carrier connections, outbound messages or integrations.

Session memory survives reloads but not process restarts. Reset restores three seeded fixtures. Sessions are bounded to 500 request records and 50 cases; reset after exporting evidence when full. Multiple local tabs share this process's state. This is not a production authentication boundary or database.

Cases follow Open ? Investigating ? Escalated or Resolved. Escalated and Resolved can return to Investigating. Evidence must belong to its case. Draft generation requires evidence; templates are editable and never sent. Text and JSON downloads remain local.

The visual system uses navy, teal, neutral bordered surfaces and textual status chips. JSON wraps within the viewport. Native dialogs contain keyboard focus and support Escape. Restrictive same-origin CSP, static allowlisting, method allowlisting and body/input bounds protect the local service. Untrusted UI values use textContent or form values.

## Troubleshooting runbook

1. Confirm the startup URL and `GET /health` before investigating request handling.
2. Read the HTTP response, headers and correlation ID before changing input. Failed attempts remain in `/api/state`.
3. For 401 replace the lab credential. For 429 inspect Retry-After and the lab clock. For 504 reconcile the same key before creating another message.
4. For 202 inspect delivery independently. Advance pending messages, compare the unaffected route and record the result.
5. Add impact and next steps to notes, attach evidence and inspect the generated communication before downloading.
6. If the service is unavailable, restart with `npm start`. If the port is occupied, set `PORT`. Restarting loses session memory; download evidence first.

## Manual review checklist

- Keyboard: follow the skip link, tab through the queue and forms, verify visible focus. Open each dialog, tab within it, press Escape and confirm focus returns to its trigger.
- Responsive: inspect at 1440, 1200, 899 and 375 pixels. Confirm stacking and no horizontal page overflow, including long JSON and identifiers.
- States: inspect an empty custom case, no-match filters and reset filters. Try invalid fields, expired credentials, filtered delivery, quota retry disabled state and timeout reconciliation. Submission preserves values and disables duplicate actions.
- Accessibility: check labelled controls, recipient help, field errors, first-invalid-field focus, polite announcements, actionable alerts, ordered timeline and status text independent of colour. Enable reduced motion.
- Persistence: save notes, priority, status and evidence, then reload. Confirm restoration. Cancel reset, then confirm reset and verify fixtures return.
- Downloads: generate and edit all five draft types. Download text and JSON, inspect correlation and delivery events. No communications are sent.
- DevTools: inspect same-origin requests, CSP and preserved failures; verify there are no external asset or network calls.
