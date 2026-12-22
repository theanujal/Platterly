import { getTimeZone, getTranslations } from "next-intl/server";
import { instant } from "@/lib/time/timezone";
import { NewOrderMenu } from "./new-order-menu";
import { DashboardRangePicker } from "./dashboard-range-picker";
import type { DateRange } from "@/lib/time/date-range";

/** Which greeting for an hour of the day (in the kitchen's zone): morning before 12, afternoon before 17, else evening. */
export function greetingKey(hour: number): "goodMorning" | "goodAfternoon" | "goodEvening" {
  if (hour < 12) return "goodMorning";
  if (hour < 17) return "goodAfternoon";
  return "goodEvening";
}

// Time arithmetic, not display: "en-IN" here only reads the hour in the kitchen's zone as digits.
const hourNow = (timeZone: string) => Number(instant(new Date(), timeZone, "en-IN", { hour: "numeric", hour12: false }));

/** Greeting on the left; the date range picker and the New Order split button on the right. */
export async function DashboardHeader({
  name,
  businessName,
  allowed,
  range,
  todayIso,
}: {
  name: string;
  businessName: string;
  range: DateRange;
  todayIso: string;
  allowed: { order: boolean; quotation: boolean; lead: boolean; catalog: boolean };
}) {
  const [t, timeZone] = await Promise.all([getTranslations("dashboard.header"), getTimeZone()]);
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold">
          {t("title", { greeting: t(greetingKey(hourNow(timeZone))), name })} <span aria-hidden>👋</span>
        </h1>
        <p className="text-sm text-muted-foreground">{t("subtitle", { business: businessName })}</p>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <DashboardRangePicker range={range} todayIso={todayIso} />
        <NewOrderMenu allowed={allowed} />
      </div>
    </div>
  );
}
