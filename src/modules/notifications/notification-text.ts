import en from "../../../packages/messages/en.json";
import { intlLocale } from "@/lib/format/locale";
import { translatorFor, type Translate } from "@/i18n/translator";

/** The ids under `notifications` that are alerts (`duty` holds the staff duty words an alert names). */
export type NotificationKey = Exclude<keyof typeof en.notifications, "duty">;
/** Language-neutral values of an alert: typed names raw, money already formatted, dates as `YYYY-MM-DD`, a duty as its code. */
export type TextParams = Record<string, string | number>;

/** The parts a message may leave out; `notificationText` stores them as `none`, which the message's ICU `select` tests. */
const OPTIONAL: Partial<Record<NotificationKey, string[]>> = {
  planChanged: ["previousPlan"],
  orderNew: ["orderNumber", "eventDate"],
  orderSentToKitchen: ["orderNumber", "eventDate"],
  menuApproved: ["orderNumber"],
  menuChangesRequested: ["orderNumber"],
  menuChangeAfterApproval: ["orderNumber"],
  venueDetailsReceived: ["orderNumber"],
  paymentReceived: ["orderNumber"],
  paymentUpiClaimed: ["orderNumber"],
  paymentOverpaid: ["orderNumber"],
  staffAssigned: ["orderNumber", "eventDate"],
  taskAssigned: ["orderNumber", "dueDate"],
  foodDispatched: ["orderNumber", "eventTitle", "driverName"],
  foodDelivered: ["orderNumber", "eventTitle"],
  eventTomorrow: ["orderNumber", "eventAddress"],
  paymentOverdue: ["orderNumber"],
  taskDue: ["orderNumber"],
  taskOverdue: ["orderNumber"],
};

// Event and task dates are stored as UTC midnight of their calendar day, so they are read back in UTC.
const DATE_FORMAT = new Intl.DateTimeFormat(intlLocale("en"), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** What a message is formatted with: dates written out, and a duty code turned into the locale's duty word (an unknown code stays as it is). */
export function displayParams(t: Translate, formatDate: (day: string) => string, params: TextParams): TextParams {
  const out: TextParams = {};
  for (const [name, value] of Object.entries(params)) {
    if (name.endsWith("Date") && value !== "none") out[name] = formatDate(String(value));
    else if (name === "duty" && (en.notifications.duty as Record<string, string>)[String(value)]) out[name] = t(`notifications.duty.${value}`);
    else out[name] = value;
  }
  return out;
}

/** The stored form of an alert (key + raw params, for any language later) and its English `title`/`message` (what old builds and emails show). */
export function notificationText(key: NotificationKey, params: Record<string, string | number | undefined> = {}) {
  const textParams = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined)) as TextParams;
  for (const name of OPTIONAL[key] ?? []) if (textParams[name] === undefined || textParams[name] === "") textParams[name] = "none";
  const t = translatorFor("en");
  const shown = displayParams(t, (day) => DATE_FORMAT.format(new Date(`${day}T00:00:00Z`)), textParams);
  return { textKey: key, textParams, title: t(`notifications.${key}.title`, shown), message: t(`notifications.${key}.message`, shown) };
}
