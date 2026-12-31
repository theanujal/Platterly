import type { PaymentRow } from "./types";

/**
 * Which payment methods and whether pay links, by the kitchen's country from `/me` (W8). The app's small copy of
 * `src/modules/payments/payment-math.ts`; Caterly checks again. India, or a missing or unknown country: as before.
 */
const INDIA: readonly PaymentRow["method"][] = ["UPI", "CASH", "CARD", "NET_BANKING", "BANK_TRANSFER"];
const ABROAD: readonly PaymentRow["method"][] = ["CASH", "CARD", "BANK_TRANSFER"];
const ABROAD_CODES = ["US", "GB", "CA", "AU"];

export const onlinePaymentsIn = (countryCode: string | undefined): boolean => !ABROAD_CODES.includes(countryCode ?? "IN");

export const paymentMethodsFor = (countryCode: string | undefined): readonly PaymentRow["method"][] => (onlinePaymentsIn(countryCode) ? INDIA : ABROAD);
