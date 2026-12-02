import { useTranslations } from "use-intl";
import { useFormatter } from "./format";
import type { Booking } from "@/lib/types";

/** "N-1 · Sat 6 Dec Lunch" for each clashing order (meal dates are calendar days stored as UTC midnight). */
export function useBookingText() {
  const format = useFormatter();
  const meal = useTranslations("mealType");
  return (bookings: Booking[]) =>
    bookings
      .map((b) => [b.label, ...b.meals.map((m) => `${format.dateTime(new Date(`${m.date}T00:00:00Z`), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })} ${meal(m.mealType as never)}`)].join(" · "))
      .join("; ");
}

