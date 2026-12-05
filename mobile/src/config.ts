import { Platform } from "react-native";

// Point this at your backend. The backend's "npm run dev" default is port 3000.
//
// - iOS Simulator: http://localhost:3000 works as-is.
// - Android Emulator: localhost on the host machine is 10.0.2.2 from inside the emulator.
// - Physical device (Expo Go): use your computer's LAN IP, e.g. http://192.168.1.23:3000.
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL ?? (Platform.OS === "android" ? "http://10.0.2.2:3000" : "http://localhost:3000");

export const SEEDED_CALLER_PHONE = "+910000000001";
export const SEEDED_LISTENER_ID = "listener_asha";
export const SEEDED_LISTENER_NAME = "Asha";
