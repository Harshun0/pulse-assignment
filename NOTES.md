# NOTES

## Key design decisions

- **First minute charged on connect.** `POST /calls` charges ₹1 immediately
  (`chargeFirstMinute` in `backend/src/billing.ts`) rather than waiting for the first
  heartbeat. This means a call can't be started without at least ₹1 of balance, and it
  makes "a 61s call bills ₹2" fall out naturally: minute 1 on connect, minute 2 the
  instant `elapsedSeconds >= 60`.

- **Billing is idempotent per minute, not per heartbeat.** `settleCall` compares
  "minutes started so far" (`floor(elapsedSeconds/60) + 1`) against
  `call.chargedMinutes` and only charges the difference. Two heartbeats 15s apart in
  the same minute see no difference, so no double charge — this is what makes the
  "double heartbeat" requirement hold without any extra de-duplication logic (no
  heartbeat IDs, no idempotency keys needed).

- **Auto-end is server-driven and immediate.** The moment a charge brings balance to
  exactly 0, the call is marked `ended` / `zero_balance` in the same request that made
  the charge — not on a subsequent heartbeat. This avoids a window where the call is
  technically over-balance but still "active."

- **In-memory store, single process.** Fine for this assessment's scope; explicitly
  not durable across restarts (the store re-seeds on boot). `backend/src/store.ts` is
  the only place that would need to change to swap in SQLite.

- **Double-tap safety lives on the server, not just the client.** `POST /calls`
  returns the caller's existing active call instead of creating a second one if one is
  already in progress — this matters because the client's own disable-while-pending
  guard can't protect against a retried request after a dropped response. The client
  additionally guards with a ref-based in-flight flag so a fast double-tap doesn't even
  fire a second request in the common case.

- **Client never computes charges.** The in-call screen renders `balance` and
  `elapsed_seconds` straight from the server's heartbeat/end response. The only
  client-side time math is a 1-second cosmetic tick between heartbeats so the clock
  doesn't visibly freeze for 15s at a time — it's purely cosmetic and gets overwritten
  by the next server response.

## One thing the AI got wrong, fixed by hand

The first draft of the backend test helper (`loginAndTopUp` in
`backend/test/billing.test.ts`) called `POST /auth/otp/request` twice in a row — once
to "log in," then again inside a second helper just to read back the dev code — which
silently overwrote the first OTP with a second one before anything verified it. It
happened to still pass because the second code was the one actually used, but it was
fragile (relying on request-overwrites-request ordering) and confusing to read. Fixed
by having the one `/auth/otp/request` call capture `dev_code` directly from its own
response and feeding that into `/auth/otp/verify`, removing the redundant second
request entirely.
