import type { Call, Caller } from "./store.js";

export const RATE_PER_MINUTE = 1; // ₹1 per started minute

// Design decision (see NOTES.md): the first minute is charged immediately on
// connect, not on the first heartbeat. A call cannot start without at least
// ₹1 of balance. Minute N is considered "started" once elapsedSeconds >=
// (N-1)*60, so a 61s call has started minute 2 and bills ₹2 total.

export function minutesStartedFor(elapsedSeconds: number): number {
  return Math.floor(elapsedSeconds / 60) + 1;
}

/**
 * Charges whatever minutes have newly started since the last charge, one
 * rupee at a time, stopping the instant balance hits zero. Idempotent within
 * the same minute: calling this twice before a new minute starts charges
 * nothing extra.
 */
export function settleCall(call: Call, caller: Caller, nowMs: number): { charged: number; endedNow: boolean } {
  if (call.status === "ended") {
    return { charged: 0, endedNow: false };
  }

  const elapsedSeconds = Math.floor((nowMs - call.startedAt) / 1000);
  const minutesStarted = minutesStartedFor(elapsedSeconds);
  const minutesOwed = Math.max(0, minutesStarted - call.chargedMinutes);

  let charged = 0;
  let endedNow = false;

  for (let i = 0; i < minutesOwed; i++) {
    if (caller.balance <= 0) {
      break;
    }
    caller.balance -= RATE_PER_MINUTE;
    call.chargedMinutes += 1;
    charged += RATE_PER_MINUTE;

    if (caller.balance <= 0) {
      call.status = "ended";
      call.endedAt = nowMs;
      call.endReason = "zero_balance";
      endedNow = true;
      break;
    }
  }

  return { charged, endedNow };
}

/** Charges the first minute on connect. Returns false if balance was insufficient. */
export function chargeFirstMinute(call: Call, caller: Caller): boolean {
  if (caller.balance < RATE_PER_MINUTE) {
    return false;
  }
  caller.balance -= RATE_PER_MINUTE;
  call.chargedMinutes = 1;
  if (caller.balance <= 0) {
    call.status = "ended";
    call.endedAt = call.startedAt;
    call.endReason = "zero_balance";
  }
  return true;
}
