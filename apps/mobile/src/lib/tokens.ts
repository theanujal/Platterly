import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * One saved value: the phone's secure store (Keychain / Keystore). Expo web is only the 375 px dev check on the Mac, so it uses the page's storage
 * (shortcut: a web token is readable by page scripts; never ship the web target as a product without an httpOnly cookie instead).
 */
function saved(key: string) {
  return {
    async get(): Promise<string | null> {
      if (Platform.OS === "web") return globalThis.localStorage?.getItem(key) ?? null;
      return SecureStore.getItemAsync(key);
    },
    async set(value: string): Promise<void> {
      if (Platform.OS === "web") return void globalThis.localStorage?.setItem(key, value);
      await SecureStore.setItemAsync(key, value);
    },
    async clear(): Promise<void> {
      if (Platform.OS === "web") return void globalThis.localStorage?.removeItem(key);
      await SecureStore.deleteItemAsync(key);
    },
  };
}

/** The session token. */
export const tokens = saved("caterly_session");
/** The location the owner picked (none = all locations). */
export const savedLocation = saved("caterly_location");
