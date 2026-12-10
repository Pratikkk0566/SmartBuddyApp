import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
// Web deliberately keeps credentials only in memory. Native tokens use the OS keychain.
const memory = new Map<string, string>();
export async function readSecure(key: string): Promise<string | null> {
  return Platform.OS === "web"
    ? (memory.get(key) ?? null)
    : SecureStore.getItemAsync(key);
}
export async function writeSecure(
  key: string,
  value: string | null,
): Promise<void> {
  if (Platform.OS === "web") {
    if (value === null) memory.delete(key);
    else memory.set(key, value);
    return;
  }
  if (value === null) await SecureStore.deleteItemAsync(key);
  else
    await SecureStore.setItemAsync(key, value, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
}
