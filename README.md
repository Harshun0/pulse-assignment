# Pulse — mobile + backend engineering assessment

A compact paid audio-call app. Media is mocked — no WebRTC or real audio/video. The
backend is the sole source of truth for wallet balance and billing; the client only
displays what the server returns.

- `backend/` — Node + TypeScript + Express, in-memory store.
- `mobile/` — React Native (Expo), TypeScript.

## Run the backend

```bash
cd backend
npm install
npm run dev
```

Listens on `http://localhost:3000`. Seeded data (recreated on every restart, since the
store is in-memory):

- Caller: phone `+910000000001`, starting balance `₹0`.
- Listener: id `listener_asha`, name "Asha".

### Run the backend tests

```bash
cd backend
npm test
```

Covers the two required cases plus a couple of supporting ones:

1. A double heartbeat inside the same minute results in only one ₹1 charge.
2. The call auto-ends the instant balance reaches zero, with no extra debit.
3. A 61-second call bills ₹2 total (two started minutes).
4. Starting a call with ₹0 balance is rejected.
5. Double-tapping "start call" returns the existing active call instead of creating
   a second one (and does not double-charge).

## Run the mobile client

```bash
cd mobile
npm install
npm start
```

Then press `i` for the iOS Simulator, `a` for an Android emulator, or scan the QR code
with Expo Go on a physical device.

The client talks to `http://localhost:3000` by default (see
[`mobile/src/config.ts`](mobile/src/config.ts)):

- iOS Simulator: `localhost` works as-is.
- Android Emulator: the app already rewrites this to `10.0.2.2` automatically.
- Physical device via Expo Go: both the phone and the backend's machine must be on the
  same network; set `EXPO_PUBLIC_API_BASE_URL=http://<your-lan-ip>:3000` before
  `npm start`.

### Using the app

1. Enter the seeded phone number (prefilled: `+910000000001`) and tap **Send OTP**.
   The backend returns the code directly in the response (`dev_code`) — it is also
   shown on screen and logged to the backend console — since no real SMS is sent.
2. Enter that code and tap **Verify & Log in**.
3. On the home screen, tap **Top up ₹5** (the balance starts at ₹0, so a call cannot
   start until you do this).
4. Tap **Call** to start a call with Asha. The call connects immediately (auto-accept)
   and the first minute is charged on connect.
5. The in-call screen shows elapsed time and balance, both driven by the server (the
   client polls `POST /calls/:id/heartbeat` every 15s). Tap **End** to hang up, or wait
   for the balance to hit ₹0 — the server ends the call automatically and the screen
   shows "Call ended — balance reached ₹0" before returning home.

## API shape

```
POST /auth/otp/request       { phone }                → { dev_code, expires_in_seconds }
POST /auth/otp/verify        { phone, code }           → { token, caller_id, balance }
GET  /wallet                                            → { balance }
POST /wallet/topups          { amount }                 → { balance }
GET  /listeners                                         → { listeners: [{ id, name }] }
POST /calls                  { listener_id }            → call state (starts + charges minute 1)
POST /calls/:id/heartbeat    {}                          → call state (settles any newly started minute)
POST /calls/:id/end          {}                          → call state (settles, then ends)
GET  /calls/:id                                          → call state
```

All endpoints except `/auth/*` require `Authorization: Bearer <token>` from
`/auth/otp/verify`. Call state shape:

```json
{
  "id": "call_1",
  "listener_id": "listener_asha",
  "status": "active | ended",
  "elapsed_seconds": 61,
  "minute": 2,
  "charged_minutes": 2,
  "balance": 3,
  "end_reason": "user_ended | zero_balance | null"
}
```

## Billing design decision

The first minute is charged **on connect**, not on the first heartbeat — see
[`backend/src/billing.ts`](backend/src/billing.ts) and [NOTES.md](NOTES.md). A call
cannot be started with less than ₹1 of balance. From then on, each heartbeat settles
whatever minutes have newly "started" since the last charge (minute N starts at
`elapsedSeconds >= (N-1)*60`), charging ₹1 per minute and stopping — and auto-ending
the call — the instant balance reaches zero.

## What's not included

Refresh tokens, signed payment webhooks, listener search/pagination, a scaling
write-up, and CallKit/foreground-service notes were cut per the assessment's own
priority order to keep the system small and correct.
