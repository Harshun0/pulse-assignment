import { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { api, CallState } from "../api";
import { SEEDED_LISTENER_NAME } from "../config";

const HEARTBEAT_INTERVAL_MS = 15_000;

type Props = {
  token: string;
  initialCall: CallState;
  onCallEnded: (call: CallState) => void;
};

function formatElapsed(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export default function InCallScreen({ token, initialCall, onCallEnded }: Props) {
  const [call, setCall] = useState(initialCall);
  // The server is the source of truth for elapsed_seconds and balance; this ref
  // just lets the on-screen clock tick smoothly between heartbeats.
  const lastSync = useRef({ atMs: Date.now(), elapsedSeconds: initialCall.elapsed_seconds });
  const [displayElapsed, setDisplayElapsed] = useState(initialCall.elapsed_seconds);
  const endingRef = useRef(false);

  useEffect(() => {
    lastSync.current = { atMs: Date.now(), elapsedSeconds: call.elapsed_seconds };
    setDisplayElapsed(call.elapsed_seconds);

    if (call.status === "ended") {
      // Zero-balance ends are server-initiated and unexpected to the user, so
      // leave the "balance reached ₹0" message on screen briefly before
      // returning home. A user-initiated hangup can leave immediately.
      const delay = call.end_reason === "zero_balance" ? 1800 : 0;
      const timer = setTimeout(() => onCallEnded(call), delay);
      return () => clearTimeout(timer);
    }
  }, [call]);

  useEffect(() => {
    const tick = setInterval(() => {
      const deltaSeconds = Math.floor((Date.now() - lastSync.current.atMs) / 1000);
      setDisplayElapsed(lastSync.current.elapsedSeconds + deltaSeconds);
    }, 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    if (call.status !== "active") return;
    const beat = setInterval(async () => {
      try {
        const updated = await api.heartbeat(token, call.id);
        setCall(updated);
      } catch {
        // Transient network errors just get retried on the next heartbeat tick.
      }
    }, HEARTBEAT_INTERVAL_MS);
    return () => clearInterval(beat);
  }, [call.id, call.status, token]);

  async function hangUp() {
    if (endingRef.current) return;
    endingRef.current = true;
    try {
      const ended = await api.endCall(token, call.id);
      setCall(ended);
    } catch {
      onCallEnded({ ...call, status: "ended", end_reason: "user_ended" });
    }
  }

  const zeroBalanceEnd = call.status === "ended" && call.end_reason === "zero_balance";

  return (
    <View style={styles.container}>
      <Text style={styles.listenerName}>{SEEDED_LISTENER_NAME}</Text>
      <Text style={styles.status}>{zeroBalanceEnd ? "Call ended — balance reached ₹0" : "Connected"}</Text>

      <Text style={styles.elapsed}>{formatElapsed(displayElapsed)}</Text>

      <View style={styles.balanceRow}>
        <Text style={styles.balanceLabel}>Balance</Text>
        <Text style={styles.balanceValue}>₹{call.balance}</Text>
      </View>

      {call.status === "active" && (
        <Pressable style={styles.endButton} onPress={hangUp}>
          <Text style={styles.endButtonText}>End</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#0b0b0f", padding: 24 },
  listenerName: { color: "#fff", fontSize: 28, fontWeight: "700" },
  status: { color: "#9aa0a6", marginTop: 8, textAlign: "center" },
  elapsed: { color: "#fff", fontSize: 56, fontWeight: "300", marginTop: 40, fontVariant: ["tabular-nums"] },
  balanceRow: { flexDirection: "row", alignItems: "baseline", gap: 8, marginTop: 24 },
  balanceLabel: { color: "#9aa0a6" },
  balanceValue: { color: "#fff", fontSize: 20, fontWeight: "600" },
  endButton: {
    marginTop: 64,
    backgroundColor: "#ef4444",
    borderRadius: 40,
    width: 80,
    height: 80,
    alignItems: "center",
    justifyContent: "center",
  },
  endButtonText: { color: "#fff", fontWeight: "700", fontSize: 16 },
});
