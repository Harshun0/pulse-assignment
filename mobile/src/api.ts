import { API_BASE_URL } from "./config";

export type CallState = {
  id: string;
  listener_id: string;
  status: "active" | "ended";
  elapsed_seconds: number;
  minute: number;
  charged_minutes: number;
  balance: number;
  end_reason: "user_ended" | "zero_balance" | null;
};

class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(options.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, body.error ?? `Request failed (${res.status})`);
  }
  return body as T;
}

export const api = {
  requestOtp: (phone: string) =>
    request<{ ok: boolean; dev_code: string; expires_in_seconds: number }>("/auth/otp/request", {
      method: "POST",
      body: JSON.stringify({ phone }),
    }),

  verifyOtp: (phone: string, code: string) =>
    request<{ token: string; caller_id: string; balance: number }>("/auth/otp/verify", {
      method: "POST",
      body: JSON.stringify({ phone, code }),
    }),

  getWallet: (token: string) => request<{ balance: number }>("/wallet", { method: "GET" }, token),

  topUp: (token: string, amount: number) =>
    request<{ balance: number }>("/wallet/topups", { method: "POST", body: JSON.stringify({ amount }) }, token),

  startCall: (token: string, listenerId: string) =>
    request<CallState>("/calls", { method: "POST", body: JSON.stringify({ listener_id: listenerId }) }, token),

  heartbeat: (token: string, callId: string) =>
    request<CallState>(`/calls/${callId}/heartbeat`, { method: "POST", body: JSON.stringify({}) }, token),

  endCall: (token: string, callId: string) =>
    request<CallState>(`/calls/${callId}/end`, { method: "POST", body: JSON.stringify({}) }, token),
};

export { ApiError };
