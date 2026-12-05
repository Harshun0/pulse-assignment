// In-memory data store. Nothing here persists across process restarts — fine for this assessment.

export type OtpEntry = { code: string; expiresAt: number };

export type Caller = {
  id: string;
  phone: string;
  balance: number; // whole rupees
};

export type Listener = {
  id: string;
  name: string;
};

export type CallStatus = "active" | "ended";
export type EndReason = "user_ended" | "zero_balance" | null;

export type Call = {
  id: string;
  callerId: string;
  listenerId: string;
  status: CallStatus;
  startedAt: number; // ms epoch
  endedAt: number | null;
  chargedMinutes: number; // how many ₹1 minute-charges have been billed
  endReason: EndReason;
};

let nextCallId = 1;

export const db = {
  callersByPhone: new Map<string, Caller>(),
  callersById: new Map<string, Caller>(),
  listeners: new Map<string, Listener>(),
  otps: new Map<string, OtpEntry>(), // key: phone
  tokens: new Map<string, string>(), // token -> callerId
  calls: new Map<string, Call>(),
  activeCallByCaller: new Map<string, string>(), // callerId -> callId
};

export function resetStore() {
  db.callersByPhone.clear();
  db.callersById.clear();
  db.listeners.clear();
  db.otps.clear();
  db.tokens.clear();
  db.calls.clear();
  db.activeCallByCaller.clear();
  nextCallId = 1;
  seed();
}

export function seed() {
  const caller: Caller = { id: "caller_1", phone: "+910000000001", balance: 0 };
  db.callersByPhone.set(caller.phone, caller);
  db.callersById.set(caller.id, caller);

  const listener: Listener = { id: "listener_asha", name: "Asha" };
  db.listeners.set(listener.id, listener);
}

export function newCallId(): string {
  return `call_${nextCallId++}`;
}

seed();
