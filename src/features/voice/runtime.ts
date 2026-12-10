import { Platform, isRunningInExpoGo, requireOptionalNativeModule } from "expo";
import type { Recognizer } from "./session";

export type VoiceSupport = {
  available: boolean;
  reason: "ready" | "expo-go" | "missing-module" | "browser";
  message: string;
};
export function voiceSupport(): VoiceSupport {
  if (Platform.OS === "web") {
    const scope = globalThis as typeof globalThis & {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    return scope.SpeechRecognition || scope.webkitSpeechRecognition
      ? { available: true, reason: "ready", message: "" }
      : {
          available: false,
          reason: "browser",
          message:
            "Voice is not available in this browser. You can type your request below.",
        };
  }
  if (isRunningInExpoGo())
    return {
      available: false,
      reason: "expo-go",
      message:
        "For voice, open the installed SmartBuddy app instead of Expo Go. You can still type your request here.",
    };
  try {
    if (requireOptionalNativeModule("ExpoSpeechRecognition"))
      return { available: true, reason: "ready", message: "" };
  } catch {
    /* An older app can still provide typed entry. */
  }
  return {
    available: false,
    reason: "missing-module",
    message:
      "This installed app needs the latest SmartBuddy update for voice. You can type your request below.",
  };
}
export async function loadRecognizer(
  load: () => Promise<Recognizer> = async () =>
    (await import("expo-speech-recognition")).ExpoSpeechRecognitionModule,
): Promise<Recognizer> {
  const support = voiceSupport();
  if (!support.available) throw new Error(support.message);
  return load();
}
