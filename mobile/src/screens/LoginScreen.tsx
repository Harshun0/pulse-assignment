import { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, Alert } from "react-native";
import { api, ApiError } from "../api";
import { SEEDED_CALLER_PHONE } from "../config";

type Props = {
  onLoggedIn: (token: string, balance: number) => void;
};

export default function LoginScreen({ onLoggedIn }: Props) {
  const [phone, setPhone] = useState(SEEDED_CALLER_PHONE);
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [busy, setBusy] = useState(false);

  async function sendOtp() {
    setBusy(true);
    try {
      const res = await api.requestOtp(phone.trim());
      setDevCode(res.dev_code); // dev-only: a real app would never surface this
      setStep("otp");
    } catch (e) {
      Alert.alert("Could not send OTP", e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp() {
    setBusy(true);
    try {
      const res = await api.verifyOtp(phone.trim(), code.trim());
      onLoggedIn(res.token, res.balance);
    } catch (e) {
      Alert.alert("Invalid code", e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Pulse</Text>

      <Text style={styles.label}>Phone number</Text>
      <TextInput
        style={styles.input}
        value={phone}
        onChangeText={setPhone}
        editable={step === "phone"}
        keyboardType="phone-pad"
      />

      {step === "phone" && (
        <Pressable style={styles.button} disabled={busy} onPress={sendOtp}>
          <Text style={styles.buttonText}>{busy ? "Sending..." : "Send OTP"}</Text>
        </Pressable>
      )}

      {step === "otp" && (
        <>
          {devCode && <Text style={styles.hint}>Dev mock SMS code: {devCode}</Text>}
          <Text style={styles.label}>Enter OTP</Text>
          <TextInput
            style={styles.input}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            autoFocus
          />
          <Pressable style={styles.button} disabled={busy || code.length === 0} onPress={verifyOtp}>
            <Text style={styles.buttonText}>{busy ? "Verifying..." : "Verify & Log in"}</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "#0b0b0f" },
  title: { fontSize: 36, fontWeight: "700", color: "#fff", marginBottom: 32, textAlign: "center" },
  label: { color: "#9aa0a6", marginBottom: 6, marginTop: 16 },
  input: {
    backgroundColor: "#1a1b22",
    color: "#fff",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  hint: { color: "#4ade80", marginTop: 12 },
  button: {
    marginTop: 24,
    backgroundColor: "#6d5efc",
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: "center",
  },
  buttonText: { color: "#fff", fontWeight: "600", fontSize: 16 },
});
