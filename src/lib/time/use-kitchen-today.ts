"use client";
import { useTimeZone } from "next-intl";
import { dayKeyInZone } from "./date-range";
import { DEFAULT_TIME_ZONE } from "./timezone";

/** The kitchen's today as "YYYY-MM-DD": next-intl carries the signed-in kitchen's zone (src/i18n/request.ts), never the browser's (W3). */
export const useKitchenToday = (): string => dayKeyInZone(new Date(), useTimeZone() ?? DEFAULT_TIME_ZONE);
