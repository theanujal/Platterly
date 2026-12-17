import en from "../../../packages/messages/en.json";
import { translatorFor } from "@/i18n/translator";
import { displayParams } from "../../../packages/messages/notification-line";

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

/** The stored form of an alert (key + raw params, for any language later) and its English `title`/`message` (what old builds and emails show). */
export function notificationText(key: NotificationKey, params: Record<string, string | number | undefined> = {}) {
  const textParams = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined)) as TextParams;
  for (const name of OPTIONAL[key] ?? []) if (textParams[name] === undefined || textParams[name] === "") textParams[name] = "none";
  const t = translatorFor("en");
  const shown = displayParams(t, "en", textParams);
  return { textKey: key, textParams, title: t(`notifications.${key}.title`, shown), message: t(`notifications.${key}.message`, shown) };
}
