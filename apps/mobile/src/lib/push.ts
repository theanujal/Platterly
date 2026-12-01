/** Expo web (the 375 px dev check) has no push: this stand-in keeps expo-notifications out of the web bundle. Phones use push.native.ts. */
export function usePush() {}
