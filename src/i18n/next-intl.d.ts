import type { Locale } from "@platterly/messages";
import type en from "../../packages/messages/en.json";

// Typed keys: a `t("…")` call for a key English lacks fails `npm run typecheck`, which is how a missing English message fails CI.
declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof en;
  }
}
