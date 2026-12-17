import { describe, expect, it } from "vitest";
import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser";
import en from "../../../../packages/messages/en.json";
import { notificationText, type NotificationKey, type TextParams } from "../notification-text";

const CORE_KEYS = Object.keys(en.notifications).filter((k) => k !== "duty");
const A = "Asha Rao";
const ORD = { orderNumber: "ORD-0001", customerName: A };
const WED = { eventName: "Wedding", customerName: A };
const ORDEV = { orderNumber: "ORD-0001", eventName: "Wedding", customerName: A };
const SENT = "ready for preparation. Review the stock it needs on the order's Inventory tab.";
const PAUSE = "Nothing will be deleted.";

// [key, params, title, message]: today's English from baseline-en.json (Task 0), one row per distinct title + message.
const ROWS: [NotificationKey, TextParams, string, string][] = [
  ["tenantSuspended", {}, "Account suspended", "Your account has been suspended. Sign-in and your customer links are paused. Please contact Platterly to restore it."],
  ["tenantDeactivated", {}, "Account deactivated", "Your account has been deactivated. Please contact Platterly if this is unexpected."],
  ["tenantActive", {}, "Account active again", "Your account is active again. Sign-in and your customer links work as before."],
  ["planChanged", { plan: "Professional", previousPlan: "Trial" }, "Your plan changed", "Your plan changed from Trial to Professional."],
  ["planChanged", { plan: "Professional" }, "Your plan changed", "You are now on the Professional plan."],
  ["providerDisconnected", { channel: "Email" }, "Email switched off", "Email was switched off for your account, so those messages are not being sent. Contact Platterly if you did not expect this."],
  ["providerDisconnected", { channel: "WhatsApp" }, "WhatsApp switched off", "WhatsApp was switched off for your account, so those messages are not being sent. Contact Platterly if you did not expect this."],
  ["orderNew", { ...ORD, eventDate: "2031-12-20" }, "New order", "Order ORD-0001 from Asha Rao for 20 Dec 2031."],
  ["orderNew", { customerName: A, eventDate: "2031-12-21" }, "New order", "An order from Asha Rao for 21 Dec 2031."],
  ["orderSentToKitchen", { ...ORD, eventDate: "2031-12-20" }, "Order sent to kitchen", `Order ORD-0001 for Asha Rao (20 Dec 2031) is ${SENT}`],
  ["orderSentToKitchen", { customerName: A, eventDate: "2031-12-21" }, "Order sent to kitchen", `An order for Asha Rao (21 Dec 2031) is ${SENT}`],
  ["menuApproved", ORD, "Menu approved", "Asha Rao approved the menu (ORD-0001)."],
  ["menuApproved", { customerName: A }, "Menu approved", "Asha Rao approved the menu."],
  ["menuChangesRequested", ORD, "Changes requested", "Asha Rao asked for changes to the menu (ORD-0001)."],
  ["menuChangesRequested", { customerName: A }, "Changes requested", "Asha Rao asked for changes to the menu."],
  ["menuChangeAfterApproval", ORD, "Change asked after approval", "Asha Rao asked for a change after approving (ORD-0001)."],
  ["menuChangeAfterApproval", { customerName: A }, "Change asked after approval", "Asha Rao asked for a change after approving."],
  ["venueDetailsReceived", ORD, "Venue details received", "Asha Rao sent the venue and delivery details (ORD-0001)."],
  ["venueDetailsReceived", { customerName: A }, "Venue details received", "Asha Rao sent the venue and delivery details."],
  ["quotationAccepted", { customerName: A }, "Quotation accepted", "Asha Rao accepted their quotation."],
  ["quotationRejected", { customerName: A }, "Quotation rejected", "Asha Rao rejected their quotation."],
  ["quotationChangesRequested", { customerName: A }, "Quotation changes requested", "Asha Rao asked for changes to their quotation."],
  ["paymentReceived", { ...ORD, amount: "₹12,500.00" }, "Payment received", "Asha Rao paid ₹12,500.00 for ORD-0001."],
  ["paymentReceived", { customerName: A, amount: "₹12,500.00" }, "Payment received", "Asha Rao paid ₹12,500.00."],
  ["paymentUpiClaimed", { ...ORD, amount: "₹12,500.00" }, "UPI payment to confirm", "Asha Rao says they paid ₹12,500.00 for ORD-0001."],
  ["paymentUpiClaimed", { customerName: A, amount: "₹12,500.00" }, "UPI payment to confirm", "Asha Rao says they paid ₹12,500.00."],
  ["paymentOverpaid", { ...ORD, paid: "₹25,000.00", total: "₹12,500.00" }, "Paid more than the order total", "Asha Rao has paid ₹25,000.00 for ORD-0001, more than the order total of ₹12,500.00. Check for a second payment and refund the extra."],
  ["paymentOverpaid", { customerName: A, paid: "₹25,000.00", total: "₹12,500.00" }, "Paid more than the order total", "Asha Rao has paid ₹25,000.00, more than the order total of ₹12,500.00. Check for a second payment and refund the extra."],
  ["staffAssigned", { ...ORDEV, eventDate: "2031-12-23", duty: "DELIVERY" }, "You are on an event", "You are scheduled for ORD-0001 for Asha Rao on 23 Dec 2031 as Delivery."],
  ["staffAssigned", { ...WED, eventDate: "2031-12-22", duty: "EVENT_MANAGER" }, "You are on an event", "You are scheduled for Wedding for Asha Rao on 22 Dec 2031 as Event Manager."],
  ["staffAssigned", { ...WED, eventDate: "2031-12-22", duty: "KITCHEN" }, "You are on an event", "You are scheduled for Wedding for Asha Rao on 22 Dec 2031 as Kitchen."],
  ["staffAssigned", { ...WED, eventDate: "2031-12-22", duty: "SERVING" }, "You are on an event", "You are scheduled for Wedding for Asha Rao on 22 Dec 2031 as Serving."],
  ["staffAssigned", { ...WED, eventDate: "2031-12-22", duty: "SETUP" }, "You are on an event", "You are scheduled for Wedding for Asha Rao on 22 Dec 2031 as Setup."],
  ["staffAssigned", { ...WED, eventDate: "2031-12-22", duty: "STORE" }, "You are on an event", "You are scheduled for Wedding for Asha Rao on 22 Dec 2031 as Store."],
  ["staffAssigned", { ...WED, eventDate: "2031-12-22", duty: "OTHER_DUTY" }, "You are on an event", "You are scheduled for Wedding for Asha Rao on 22 Dec 2031 as OTHER_DUTY."],
  ["taskAssigned", { ...WED, taskTitle: "Check the vehicle", dueDate: "2031-12-21" }, "A task is yours", "Check the vehicle (Wedding for Asha Rao, due 21 Dec 2031)."],
  ["taskAssigned", { ...WED, taskTitle: "Check the vehicle" }, "A task is yours", "Check the vehicle (Wedding for Asha Rao)."],
  ["taskAssigned", { ...ORDEV, taskTitle: "Check the vehicle", dueDate: "2031-12-21" }, "A task is yours", "Check the vehicle (ORD-0001 for Asha Rao, due 21 Dec 2031)."],
  ["foodDispatched", { ...ORDEV, eventTitle: "Lunch", driverName: "Ravi" }, "Food is on the way", "ORD-0001 for Asha Rao (Lunch) has left with Ravi."],
  ["foodDispatched", { ...ORDEV, driverName: "Ravi" }, "Food is on the way", "ORD-0001 for Asha Rao has left with Ravi."],
  ["foodDispatched", ORDEV, "Food is on the way", "ORD-0001 for Asha Rao has left."],
  ["foodDispatched", { ...WED, driverName: "Ravi" }, "Food is on the way", "Wedding for Asha Rao has left with Ravi."],
  ["foodDelivered", ORDEV, "Food delivered", "ORD-0001 for Asha Rao has been delivered."],
  ["foodDelivered", { ...ORDEV, eventTitle: "Lunch" }, "Food delivered", "ORD-0001 for Asha Rao (Lunch) has been delivered."],
  ["leadNew", { customerName: A }, "New lead", "Asha Rao started a booking on your public link."],
  ["leadIncomplete", { customerName: A }, "Incomplete booking", "Asha Rao left a booking unfinished."],
  ["trialEnding", { days: 1 }, "Your trial ends in 1 day", "Your free trial ends in 1 day. Upgrade to keep every feature."],
  ["trialEnding", { days: 3 }, "Your trial ends in 3 days", "Your free trial ends in 3 days. Upgrade to keep every feature."],
  ["trialEnded", {}, "Your free trial has ended", "Your free trial has ended. Choose a plan to keep every feature."],
  ["planEnding", { days: 1 }, "Your plan ends in 1 day", "Your plan ends in 1 day. Renew to keep your account open."],
  ["planEnding", { days: 3 }, "Your plan ends in 3 days", "Your plan ends in 3 days. Renew to keep your account open."],
  ["planEnded", { days: 2 }, "Payment overdue: your plan has ended", `Your plan has ended. You have 2 days left to renew before your account is paused. ${PAUSE}`],
  ["planEnded", { days: 6 }, "Payment overdue: your plan has ended", `Your plan has ended. You have 6 days left to renew before your account is paused. ${PAUSE}`],
  ["planLastDay", {}, "Last day to renew", `Your account will be paused tomorrow if the plan is not renewed. ${PAUSE}`],
  ["planPaused", {}, "Your account is paused", "The 7 days to renew have passed, so your account is paused. Renew to get back in; nothing has been deleted."],
  ["eventTomorrow", { customerName: A, eventAddress: "12 MG Road, Bengaluru" }, "Event tomorrow", "An order for Asha Rao is tomorrow at 12 MG Road, Bengaluru."],
  ["eventTomorrow", { ...ORD, orderNumber: "ORD-0003", eventAddress: "12 MG Road, Bengaluru" }, "Event tomorrow", "Order ORD-0003 for Asha Rao is tomorrow at 12 MG Road, Bengaluru."],
  ["eventTomorrow", { ...ORD, orderNumber: "ORD-0004" }, "Event tomorrow", "Order ORD-0004 for Asha Rao is tomorrow."],
  ["paymentOverdue", { customerName: A, balance: "₹400.00" }, "Payment overdue", "An order for Asha Rao has ₹400.00 unpaid and the event is over."],
  ["paymentOverdue", { ...ORD, orderNumber: "ORD-0006", balance: "₹400.00" }, "Payment overdue", "Order ORD-0006 for Asha Rao has ₹400.00 unpaid and the event is over."],
  ["taskDue", { customerName: A, eventName: "Due event", taskTitle: "Anyone due" }, "Task due today", "Anyone due (Due event for Asha Rao) is due today."],
  ["taskOverdue", { customerName: A, eventName: "Due event", taskTitle: "Driver late" }, "Task overdue", "Driver late (Due event for Asha Rao) was due yesterday and is not done."],
];

describe("notification text (L2 area 5)", () => {
  it("has every key under notifications in English, with a title and a message", () => {
    expect(CORE_KEYS).toHaveLength(33);
    for (const key of CORE_KEYS) expect(Object.keys((en.notifications as Record<string, object>)[key]).sort(), key).toEqual(["message", "title"]);
    expect(Object.keys(en.notifications.duty)).toEqual(["EVENT_MANAGER", "KITCHEN", "SERVING", "DELIVERY", "SETUP", "STORE"]);
    // te kn ta ml hi: `npm run check:messages` lists every missing key (a missing translation is reported, not a failure).
  });

  it.each(ROWS)("%s %j gives today's English", (key, params, title, message) => {
    const text = notificationText(key, params);
    expect({ title: text.title, message: text.message }).toEqual({ title, message });
    expect(text.textKey).toBe(key);
  });

  it("keeps the raw values in textParams: date as YYYY-MM-DD, absent optional parts as none, the duty as its code", () => {
    expect(notificationText("orderNew", { customerName: A }).textParams).toEqual({ customerName: A, orderNumber: "none", eventDate: "none" });
    expect(notificationText("orderNew", { customerName: A, orderNumber: "ORD-0001", eventDate: "2031-12-20" }).textParams).toEqual({ customerName: A, orderNumber: "ORD-0001", eventDate: "2031-12-20" });
    expect(notificationText("staffAssigned", { ...WED, eventDate: "2031-12-22", duty: "KITCHEN" }).textParams).toMatchObject({ duty: "KITCHEN", orderNumber: "none" });
    expect(notificationText("planChanged", { plan: "Pro" }).textParams).toEqual({ plan: "Pro", previousPlan: "none" });
  });

  it("covers the variants: plan with and without the old plan, 1 and 3 days, order with and without number and date", () => {
    expect(notificationText("planChanged", { plan: "Pro", previousPlan: "Trial" }).message).not.toBe(notificationText("planChanged", { plan: "Pro" }).message);
    expect(notificationText("trialEnding", { days: 1 }).title).toBe("Your trial ends in 1 day");
    expect(notificationText("trialEnding", { days: 3 }).title).toBe("Your trial ends in 3 days");
    expect(notificationText("orderNew", { customerName: A }).message).toBe("An order from Asha Rao.");
    expect(notificationText("orderNew", { customerName: A, orderNumber: "ORD-1" }).message).toBe("Order ORD-1 from Asha Rao.");
  });

  // Never change an existing key's arguments; add a new key - old rows keep their params forever.
  it("pins each key's English argument names", () => {
    const names = (els: MessageFormatElement[], out = new Set<string>()) => {
      for (const el of els) {
        if (el.type !== TYPE.literal && el.type !== TYPE.pound) out.add((el as { value: string }).value);
        if ("options" in el) for (const o of Object.values(el.options)) names(o.value, out);
      }
      return out;
    };
    const actual = Object.fromEntries(
      Object.entries(en.notifications).filter(([k]) => k !== "duty").map(([k, v]) => [k, [...names([...parse((v as { title: string }).title), ...parse((v as { message: string }).message)])].sort()]),
    );
    expect(actual).toEqual(PINNED_ARGUMENTS);
  });
});

const PINNED_ARGUMENTS: Record<string, string[]> = {
  tenantSuspended: [],
  tenantDeactivated: [],
  tenantActive: [],
  planChanged: ["plan", "previousPlan"],
  providerDisconnected: ["channel"],
  orderNew: ["customerName", "eventDate", "orderNumber"],
  orderSentToKitchen: ["customerName", "eventDate", "orderNumber"],
  menuApproved: ["customerName", "orderNumber"],
  menuChangesRequested: ["customerName", "orderNumber"],
  menuChangeAfterApproval: ["customerName", "orderNumber"],
  venueDetailsReceived: ["customerName", "orderNumber"],
  quotationAccepted: ["customerName"],
  quotationRejected: ["customerName"],
  quotationChangesRequested: ["customerName"],
  paymentReceived: ["amount", "customerName", "orderNumber"],
  paymentUpiClaimed: ["amount", "customerName", "orderNumber"],
  paymentOverpaid: ["customerName", "orderNumber", "paid", "total"],
  staffAssigned: ["customerName", "duty", "eventDate", "eventName", "orderNumber"],
  taskAssigned: ["customerName", "dueDate", "eventName", "orderNumber", "taskTitle"],
  foodDispatched: ["customerName", "driverName", "eventName", "eventTitle", "orderNumber"],
  foodDelivered: ["customerName", "eventName", "eventTitle", "orderNumber"],
  leadNew: ["customerName"],
  leadIncomplete: ["customerName"],
  trialEnding: ["days"],
  trialEnded: [],
  planEnding: ["days"],
  planEnded: ["days"],
  planLastDay: [],
  planPaused: [],
  eventTomorrow: ["customerName", "eventAddress", "orderNumber"],
  paymentOverdue: ["balance", "customerName", "orderNumber"],
  taskDue: ["customerName", "eventName", "orderNumber", "taskTitle"],
  taskOverdue: ["customerName", "eventName", "orderNumber", "taskTitle"],
};
