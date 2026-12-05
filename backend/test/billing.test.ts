import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { resetStore } from "../src/store.js";

const CALLER_PHONE = "+910000000001";
const LISTENER_ID = "listener_asha";

async function loginAndTopUp(app: ReturnType<typeof createApp>, amount: number) {
  const otpRes = await request(app).post("/auth/otp/request").send({ phone: CALLER_PHONE });
  const code = otpRes.body.dev_code as string;
  const verify = await request(app).post("/auth/otp/verify").send({ phone: CALLER_PHONE, code });
  const token = verify.body.token as string;
  await request(app)
    .post("/wallet/topups")
    .set("Authorization", `Bearer ${token}`)
    .send({ amount });
  return token;
}

describe("billing", () => {
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    resetStore();
    app = createApp();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("charges ₹1 on connect and a 61s call bills ₹2 total", async () => {
    const token = await loginAndTopUp(app, 5);

    const start = await request(app)
      .post("/calls")
      .set("Authorization", `Bearer ${token}`)
      .send({ listener_id: LISTENER_ID });
    expect(start.status).toBe(201);
    expect(start.body.balance).toBe(4); // ₹5 - ₹1 first-minute charge

    vi.advanceTimersByTime(61 * 1000);
    const hb = await request(app)
      .post(`/calls/${start.body.id}/heartbeat`)
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(hb.body.charged_minutes).toBe(2);
    expect(hb.body.balance).toBe(3); // ₹5 - ₹2
  });

  it("a double heartbeat in the same minute results in only one charge", async () => {
    const token = await loginAndTopUp(app, 5);
    const start = await request(app)
      .post("/calls")
      .set("Authorization", `Bearer ${token}`)
      .send({ listener_id: LISTENER_ID });
    const callId = start.body.id;
    expect(start.body.balance).toBe(4);

    vi.advanceTimersByTime(20 * 1000);
    const hb1 = await request(app)
      .post(`/calls/${callId}/heartbeat`)
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(hb1.body.charged_minutes).toBe(1);
    expect(hb1.body.balance).toBe(4);

    vi.advanceTimersByTime(15 * 1000); // still within the same minute (35s elapsed)
    const hb2 = await request(app)
      .post(`/calls/${callId}/heartbeat`)
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(hb2.body.charged_minutes).toBe(1); // no new charge
    expect(hb2.body.balance).toBe(4);
  });

  it("auto-ends the call at zero balance with no extra debit", async () => {
    const token = await loginAndTopUp(app, 2);
    const start = await request(app)
      .post("/calls")
      .set("Authorization", `Bearer ${token}`)
      .send({ listener_id: LISTENER_ID });
    const callId = start.body.id;
    expect(start.body.balance).toBe(1); // ₹2 - ₹1 first minute, still active
    expect(start.body.status).toBe("active");

    vi.advanceTimersByTime(60 * 1000); // minute 2 starts -> charges the last ₹1 -> balance 0 -> ends
    const hb = await request(app)
      .post(`/calls/${callId}/heartbeat`)
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(hb.body.balance).toBe(0);
    expect(hb.body.status).toBe("ended");
    expect(hb.body.end_reason).toBe("zero_balance");

    // Further heartbeats must not debit further (balance already 0, call already ended).
    vi.advanceTimersByTime(120 * 1000);
    const hb2 = await request(app)
      .post(`/calls/${callId}/heartbeat`)
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(hb2.body.balance).toBe(0);
    expect(hb2.body.status).toBe("ended");
  });

  it("rejects starting a call with zero balance", async () => {
    const token = await loginAndTopUp(app, 0);
    const start = await request(app)
      .post("/calls")
      .set("Authorization", `Bearer ${token}`)
      .send({ listener_id: LISTENER_ID });
    expect(start.status).toBe(402);
  });

  it("double-tapping start-call returns the same active call instead of creating a second one", async () => {
    const token = await loginAndTopUp(app, 5);
    const first = await request(app)
      .post("/calls")
      .set("Authorization", `Bearer ${token}`)
      .send({ listener_id: LISTENER_ID });
    const second = await request(app)
      .post("/calls")
      .set("Authorization", `Bearer ${token}`)
      .send({ listener_id: LISTENER_ID });
    expect(second.body.id).toBe(first.body.id);
    expect(second.body.balance).toBe(first.body.balance); // no double charge
  });
});
