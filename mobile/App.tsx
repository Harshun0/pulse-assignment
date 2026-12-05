import { useState } from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView, StyleSheet } from "react-native";
import LoginScreen from "./src/screens/LoginScreen";
import HomeScreen from "./src/screens/HomeScreen";
import InCallScreen from "./src/screens/InCallScreen";
import { CallState } from "./src/api";

type Session = { token: string; balance: number };

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [activeCall, setActiveCall] = useState<CallState | null>(null);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      {!session && (
        <LoginScreen onLoggedIn={(token, balance) => setSession({ token, balance })} />
      )}
      {session && !activeCall && (
        <HomeScreen
          token={session.token}
          balance={session.balance}
          onBalanceChange={(balance) => setSession({ ...session, balance })}
          onCallStarted={(call) => {
            setActiveCall(call);
            setSession({ ...session, balance: call.balance });
          }}
        />
      )}
      {session && activeCall && (
        <InCallScreen
          token={session.token}
          initialCall={activeCall}
          onCallEnded={(call) => {
            setSession({ ...session, balance: call.balance });
            setActiveCall(null);
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#0b0b0f" },
});
