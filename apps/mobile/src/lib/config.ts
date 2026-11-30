/** Caterly's address. See .env.example: a phone on the Wi-Fi uses the Mac's LAN IP as an sslip.io name. */
export const CATERLY_URL = process.env.EXPO_PUBLIC_CATERLY_URL ?? "http://catering.localhost:3000";
/** The Platterly Account (profile, account deletion). */
export const ACCOUNT_URL = process.env.EXPO_PUBLIC_ACCOUNT_URL ?? "http://account.localhost:3300";
