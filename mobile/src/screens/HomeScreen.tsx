import { useRef, useState } from "react";
import { View, Text, Pressable, StyleSheet, Alert } from "react-native";
import { api, ApiError, CallState } from "../api";
import { SEEDED_LISTENER_ID, SEEDED_LISTENER_NAME } from "../config";

type Props = {
  token: string;
  balance: number;
  onBalanceChange: (balance: number) => void;
  onCallStarted: (call: CallState) => void;
};

export default function HomeScreen({ token, balance, onBalanceChange, onCallStarted }: Props) {
  const [toppingUp, setToppingUp] = useState(false);
  const [startingCall, setStartingCall] = useState(false);
  // Guards a double tap even faster than React state can re-render the disabled button.
  const startInFlight = useRef(false);

  async function topUp() {
    setToppingUp(true);
    try {
      const res = await api.topUp(token, 5);
      onBalanceChange(res.balance);
    } catch (e) {
      Alert.alert("Top-up failed", e instanceof ApiError ? e.message : String(e));
    } finally {
      setToppingUp(false);
    }
  }

  async function startCall() {
    if (startInFlight.current) return;
    startInFlight.current = true;
    setStartingCall(true);
    try {
      const call = await api.startCall(token, SEEDED_LISTENER_ID);
      onCallStarted(call);
    } catch (e) {
      Alert.alert("Could not start call", e instanceof ApiError ? e.message : String(e));
    } finally {
      setStartingCall(false);
      startInFlight.current = false;
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.balanceLabel}>Wallet balance</Text>
      <Text style={styles.balance}>₹{balance}</Text>

      <Pressable style={styles.secondaryButton} disabled={toppingUp} onPress={topUp}>
        <Text style={styles.secondaryButtonText}>{toppingUp ? "Topping up..." : "Top up ₹5"}</Text>
      </Pressable>

      <View style={styles.listenerCard}>
        <Text style={styles.listenerName}>{SEEDED_LISTENER_NAME}</Text>
        <Text style={styles.listenerSub}>₹1 / minute</Text>
        <Pressable
          style={[styles.button, (startingCall || balance < 1) && styles.buttonDisabled]}
          disabled={startingCall || balance < 1}
          onPress={startCall}
        >
          <Text style={styles.buttonText}>{startingCall ? "Connecting..." : "Call"}</Text>
        </Pressable>
        {balance < 1 && <Text style={styles.hint}>Top up to start a call</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, paddingTop: 80, backgroundColor: "#0b0b0f" },
  balanceLabel: { color: "#9aa0a6", fontSize: 14 },
  balance: { color: "#fff", fontSize: 48, fontWeight: "700", marginTop: 4 },
  secondaryButton: {
    marginTop: 16,
    alignSelf: "flex-start",
    backgroundColor: "#1a1b22",
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  secondaryButtonText: { color: "#fff", fontWeight: "500" },
  listenerCard: {
    marginTop: 48,
    backgroundColor: "#1a1b22",
    borderRadius: 16,
    padding: 20,
    alignItems: "center",
  },
  listenerName: { color: "#fff", fontSize: 22, fontWeight: "600" },
  listenerSub: { color: "#9aa0a6", marginTop: 4, marginBottom: 20 },
  button: { backgroundColor: "#6d5efc", borderRadius: 10, paddingVertical: 14, paddingHorizontal: 40 },
  buttonDisabled: { opacity: 0.4 },
  buttonText: { color: "#fff", fontWeight: "600", fontSize: 16 },
  hint: { color: "#9aa0a6", marginTop: 10, fontSize: 12 },
});
