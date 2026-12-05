import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import { randomUUID } from "node:crypto";
import { db, newCallId, type Call, type Caller } from "./store.js";
import { chargeFirstMinute, settleCall, minutesStartedFor } from "./billing.js";

const OTP_TTL_MS = 2 * 60 * 1000; // 2 minutes

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  function authCaller(req: Request, res: Response, next: NextFunction) {
    const header = req.header("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    const callerId = token ? db.tokens.get(token) : undefined;
    const caller = callerId ? db.callersById.get(callerId) : undefined;
    if (!caller) {
      return res.status(401).json({ error: "unauthenticated" });
    }
    (req as Request & { caller: Caller }).caller = caller;
    next();
  }

  function serializeCall(call: Call) {
    const nowMs = call.status === "ended" && call.endedAt ? call.endedAt : Date.now();
    const elapsedSeconds = Math.floor((nowMs - call.startedAt) / 1000);
    const caller = db.callersById.get(call.callerId)!;
    return {
      id: call.id,
      listener_id: call.listenerId,
      status: call.status,
      elapsed_seconds: elapsedSeconds,
      minute: minutesStartedFor(elapsedSeconds),
      charged_minutes: call.chargedMinutes,
      balance: caller.balance,
      end_reason: call.endReason,
    };
  }

  // ---- Auth ----

  app.post("/auth/otp/request", (req: Request, res: Response) => {
    const { phone } = req.body ?? {};
    if (typeof phone !== "string" || !phone) {
      return res.status(400).json({ error: "phone is required" });
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    db.otps.set(phone, { code, expiresAt: Date.now() + OTP_TTL_MS });
    // Mock SMS: never actually sent. Dev-only field so the assessment/demo can log in.
    console.log(`[mock-sms] OTP for ${phone}: ${code}`);
    return res.json({ ok: true, dev_code: code, expires_in_seconds: OTP_TTL_MS / 1000 });
  });

  app.post("/auth/otp/verify", (req: Request, res: Response) => {
    const { phone, code } = req.body ?? {};
    if (typeof phone !== "string" || typeof code !== "string") {
      return res.status(400).json({ error: "phone and code are required" });
    }
    const entry = db.otps.get(phone);
    if (!entry || entry.code !== code || entry.expiresAt < Date.now()) {
      return res.status(401).json({ error: "invalid_or_expired_code" });
    }
    const caller = db.callersByPhone.get(phone);
    if (!caller) {
      return res.status(404).json({ error: "unknown_caller" });
    }
    db.otps.delete(phone);
    const token = randomUUID();
    db.tokens.set(token, caller.id);
    return res.json({ token, caller_id: caller.id, balance: caller.balance });
  });

  // ---- Wallet ----

  app.get("/wallet", authCaller, (req: Request, res: Response) => {
    const caller = (req as Request & { caller: Caller }).caller;
    return res.json({ balance: caller.balance });
  });

  app.post("/wallet/topups", authCaller, (req: Request, res: Response) => {
    const caller = (req as Request & { caller: Caller }).caller;
    const { amount } = req.body ?? {};
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: "amount must be a positive number" });
    }
    caller.balance += Math.floor(amount);
    return res.json({ balance: caller.balance });
  });

  // ---- Listeners ----

  app.get("/listeners", authCaller, (_req: Request, res: Response) => {
    return res.json({ listeners: Array.from(db.listeners.values()) });
  });

  // ---- Calls ----

  app.post("/calls", authCaller, (req: Request, res: Response) => {
    const caller = (req as Request & { caller: Caller }).caller;
    const { listener_id } = req.body ?? {};
    if (typeof listener_id !== "string" || !db.listeners.has(listener_id)) {
      return res.status(400).json({ error: "unknown listener_id" });
    }

    // Double-tap safety: if the caller already has an active call, return it
    // instead of starting a second one.
    const existingId = db.activeCallByCaller.get(caller.id);
    if (existingId) {
      const existing = db.calls.get(existingId);
      if (existing && existing.status === "active") {
        return res.status(200).json(serializeCall(existing));
      }
      db.activeCallByCaller.delete(caller.id);
    }

    if (caller.balance < 1) {
      return res.status(402).json({ error: "insufficient_balance" });
    }

    const call: Call = {
      id: newCallId(),
      callerId: caller.id,
      listenerId: listener_id,
      status: "active",
      startedAt: Date.now(),
      endedAt: null,
      chargedMinutes: 0,
      endReason: null,
    };
    chargeFirstMinute(call, caller);
    db.calls.set(call.id, call);
    if (call.status === "active") {
      db.activeCallByCaller.set(caller.id, call.id);
    }
    return res.status(201).json(serializeCall(call));
  });

  app.post("/calls/:id/heartbeat", authCaller, (req: Request, res: Response) => {
    const caller = (req as Request & { caller: Caller }).caller;
    const call = db.calls.get(req.params.id);
    if (!call || call.callerId !== caller.id) {
      return res.status(404).json({ error: "call_not_found" });
    }
    settleCall(call, caller, Date.now());
    if (call.status === "ended") {
      db.activeCallByCaller.delete(caller.id);
    }
    return res.json(serializeCall(call));
  });

  app.post("/calls/:id/end", authCaller, (req: Request, res: Response) => {
    const caller = (req as Request & { caller: Caller }).caller;
    const call = db.calls.get(req.params.id);
    if (!call || call.callerId !== caller.id) {
      return res.status(404).json({ error: "call_not_found" });
    }
    if (call.status === "active") {
      // Settle any minute that already started before marking it user-ended.
      settleCall(call, caller, Date.now());
      if (call.status === "active") {
        call.status = "ended";
        call.endedAt = Date.now();
        call.endReason = "user_ended";
      }
    }
    db.activeCallByCaller.delete(caller.id);
    return res.json(serializeCall(call));
  });

  app.get("/calls/:id", authCaller, (req: Request, res: Response) => {
    const caller = (req as Request & { caller: Caller }).caller;
    const call = db.calls.get(req.params.id);
    if (!call || call.callerId !== caller.id) {
      return res.status(404).json({ error: "call_not_found" });
    }
    return res.json(serializeCall(call));
  });

  return app;
}
