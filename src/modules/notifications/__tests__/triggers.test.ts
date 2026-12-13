import { describe, it, expect, afterEach, vi } from "vitest";
import { prisma } from "@/lib/db";
import { createOrder } from "@/modules/orders/order";
import { createCustomer } from "@/modules/customers/customer";
import { recordStatusChange } from "@/modules/menu-approvals/status-history";
import { notificationText } from "@/modules/notifications/notification-text";
import { kitchenWhatsAppPhone, notifyUser, onNewLead, onPaymentActivity, onPlanChanged, runDueNotifications } from "@/modules/notifications/triggers";
import { setSetting } from "@/lib/settings/settings";
import { normalizePhone } from "@/lib/phone";
import { setChannelActive, setChannelMessages } from "@/modules/notifications/channel-settings";

// Test-only Hindi: the real hi.json has no `notifications` drafts yet (Task 6).
vi.mock("../../../../packages/messages/hi.json", async (orig) => {
  const real = (await orig<{ default: Record<string, unknown> }>()).default;
  return { default: { ...real, notifications: { orderNew: { title: "नया ऑर्डर", message: "{customerName} से ऑर्डर।" } } } };
});

const orgIds: string[] = [];
const userIds: string[] = [];

afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.statusChange.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.storefrontDraft.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.order.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.customer.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = 0;
  userIds.length = 0;
});

async function makeTeam() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Spice Route", slug: `trg-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date() } });
  orgIds.push(org.id);
  const member = async (role: string) => {
    const user = await prisma.user.create({ data: { id: crypto.randomUUID(), name: role, email: `${role}-${crypto.randomUUID()}@example.test`, emailVerified: true } });
    userIds.push(user.id);
    await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: user.id, role, createdAt: new Date() } });
    return user;
  };
  return { org, sales: await member("salesEvents"), kitchen: await member("kitchen"), accounts: await member("accounts"), owner: await member("owner"), addMember: member };
}

async function makeOrder(orgId: string, actorId: string, eventStartDate: Date) {
  const customer = await createCustomer(orgId, { name: "Asha Rao", phone: `98${Math.floor(10000000 + Math.random() * 89999999)}`, email: "asha@example.test" }, actorId);
  return createOrder(orgId, { customerId: customer.id, eventStartDate, eventEndDate: eventStartDate, totalParticipants: 50, adultCount: 1, individualPricingEnabled: true, mealPlanEntries: [{ date: eventStartDate, mealType: "DINNER", price: 400 }] }, actorId);
}

const rows = (orgId: string, event: string) => prisma.notification.findMany({ where: { organizationId: orgId, event }, include: { logs: true } });

describe("notification triggers (Chunk 16)", () => {
  it("a new order alerts every team member in-app and emails the customer (on by default)", async () => {
    const t = await makeTeam();
    const order = await makeOrder(t.org.id, t.sales.id, new Date("2026-12-05"));

    const alerts = await rows(t.org.id, "order.new_alert");
    const inApp = alerts.filter((n) => n.channel === "IN_APP");
    expect(inApp.map((n) => n.recipientUserId).sort()).toEqual([t.owner.id, t.sales.id, t.kitchen.id, t.accounts.id].sort());
    expect(JSON.stringify(inApp[0].payload)).toContain("New order");

    const customerEmail = (await rows(t.org.id, "order.created")).find((n) => n.channel === "EMAIL");
    expect(customerEmail?.recipientEmail).toBe("asha@example.test");
    expect(customerEmail?.logs[0].status).not.toBe("skipped");
    expect(JSON.stringify(customerEmail?.payload)).toContain(order.orderNumber!);
  });

  it("a new order writes the key, its raw params and today's English", async () => {
    const t = await makeTeam();
    const order = await makeOrder(t.org.id, t.sales.id, new Date("2026-12-05"));
    const row = (await rows(t.org.id, "order.new_alert")).find((n) => n.channel === "IN_APP")!;
    const p = row.payload as Record<string, unknown>;
    expect(p.textKey).toBe("orderNew");
    expect(p.textParams).toEqual({ customerName: "Asha Rao", orderNumber: order.orderNumber, eventDate: "2026-12-05" });
    expect(p.title).toBe("New order");
    expect(p.message).toBe(`Order ${order.orderNumber} from Asha Rao for 5 Dec 2026.`);
    const push = (await rows(t.org.id, "order.new_alert")).find((n) => n.channel === "PUSH")!;
    expect((push.payload as Record<string, unknown>).textKey).toBe("orderNew");
  });

  it("push is in the member's language, the bell row and email text stay English", async () => {
    const t = await makeTeam();
    const hi = await t.addMember("kitchen");
    await prisma.user.update({ where: { id: hi.id }, data: { locale: "hi" } });
    await makeOrder(t.org.id, t.sales.id, new Date("2026-12-05"));
    const all = await rows(t.org.id, "order.new_alert");
    const of = (channel: string, id: string) => all.find((n) => n.channel === channel && n.recipientUserId === id)!.payload as Record<string, unknown>;
    expect(of("PUSH", hi.id).title).toBe("नया ऑर्डर");
    expect(of("PUSH", hi.id).message).toBe("Asha Rao से ऑर्डर।");
    expect(of("IN_APP", hi.id).title).toBe("New order");
    expect(of("IN_APP", hi.id).textKey).toBe("orderNew");
    expect(of("PUSH", t.sales.id).title).toBe("New order");
    expect((all.find((n) => n.channel === "EMAIL" && n.recipientEmail === hi.email)!.payload as Record<string, unknown>).title).toBe("New order");
  });

  it("notifyUser: a Hindi user's push is Hindi, the bell row English", async () => {
    const t = await makeTeam();
    await prisma.user.update({ where: { id: t.kitchen.id }, data: { locale: "hi" } });
    await notifyUser({ organizationId: t.org.id, userId: t.kitchen.id, event: "zz.user", text: notificationText("orderNew", { customerName: "Asha Rao", orderNumber: "A1" }), payload: {} });
    const all = await rows(t.org.id, "zz.user");
    const p = (c: string) => all.find((n) => n.channel === c)!.payload as Record<string, unknown>;
    expect(p("PUSH").title).toBe("नया ऑर्डर");
    expect(p("IN_APP").title).toBe("New order");
  });

  it("notifyUser in production: no user lookup, push English", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const spy = vi.spyOn(prisma.user, "findUnique");
    try {
      const t = await makeTeam();
      await prisma.user.update({ where: { id: t.kitchen.id }, data: { locale: "hi" } });
      spy.mockClear();
      await notifyUser({ organizationId: t.org.id, userId: t.kitchen.id, event: "zz.user", text: notificationText("orderNew", { customerName: "Asha Rao", orderNumber: "A1" }), payload: {} });
      // notify() itself reads the user for delivery; only the locale lookup must be gone.
      expect(spy.mock.calls.filter(([a]) => (a as { select?: { locale?: boolean } }).select?.locale)).toEqual([]);
      const push = (await rows(t.org.id, "zz.user")).find((n) => n.channel === "PUSH")!;
      expect((push.payload as Record<string, unknown>).title).toBe("New order");
    } finally {
      spy.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it("in production push stays English even for a member who saved Hindi", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const t = await makeTeam();
      const hi = await t.addMember("kitchen");
      await prisma.user.update({ where: { id: hi.id }, data: { locale: "hi" } });
      await makeOrder(t.org.id, t.sales.id, new Date("2026-12-05"));
      const push = (await rows(t.org.id, "order.new_alert")).find((n) => n.channel === "PUSH" && n.recipientUserId === hi.id)!;
      expect((push.payload as Record<string, unknown>).title).toBe("New order");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("a payment alert is not written at all for a role without payment details; the rest get the amount in textParams", async () => {
    const t = await makeTeam();
    const order = await makeOrder(t.org.id, t.sales.id, new Date("2026-12-05"));
    await onPaymentActivity(t.org.id, order.id, 12500, "received");
    const inApp = (await rows(t.org.id, "payment.received")).filter((n) => n.channel === "IN_APP");
    expect(inApp.map((n) => n.recipientUserId)).not.toContain(t.kitchen.id);
    expect(inApp.map((n) => n.recipientUserId)).toContain(t.accounts.id);
    for (const n of inApp) {
      const p = n.payload as { textKey: string; textParams: Record<string, unknown>; message: string };
      expect(p.textKey).toBe("paymentReceived");
      expect(p.textParams.amount).toBe("₹12,500.00");
      expect(p.message).toBe(`Asha Rao paid ₹12,500.00 for ${order.orderNumber}.`);
    }
  });

  it("the system-alert email still gets English title and message", async () => {
    const t = await makeTeam();
    await onPlanChanged(t.org.id, "Professional", "Trial");
    const all = await rows(t.org.id, "system.alert");
    const email = all.find((n) => n.channel === "EMAIL")!;
    const p = email.payload as Record<string, unknown>;
    expect(p.title).toBe("Your plan changed");
    expect(p.message).toBe("Your plan changed from Trial to Professional.");
    const bell = all.find((n) => n.channel === "IN_APP")!.payload as Record<string, unknown>;
    expect(bell.textKey).toBe("planChanged");
    expect(bell.textParams).toEqual({ plan: "Professional", previousPlan: "Trial" });
  });

  it("WhatsApp goes only to the owner's signup phone, never to the customer", async () => {
    const t = await makeTeam();
    await prisma.user.update({ where: { id: t.owner.id }, data: { phone: "08860756024" } });
    await makeOrder(t.org.id, t.sales.id, new Date("2026-12-05"));

    const all = await prisma.notification.findMany({ where: { organizationId: t.org.id, channel: "WHATSAPP" } });
    expect(all.map((n) => [n.event, n.recipientPhone])).toEqual([["order.new_alert", "+918860756024"]]);
    expect(JSON.stringify(all[0].payload)).toContain("whatsappParams");
  });

  it("WhatsApp goes to the business's mobile number, and falls back to the owner's signup phone", async () => {
    const t = await makeTeam();
    await prisma.user.update({ where: { id: t.owner.id }, data: { phone: "08860756024" } });
    expect(await kitchenWhatsAppPhone(t.org.id)).toBe(normalizePhone("08860756024"));
    await prisma.organization.update({ where: { id: t.org.id }, data: { contactPhone: "+919812345678" } });
    expect(await kitchenWhatsAppPhone(t.org.id)).toBe("+919812345678");
  });

  it("WhatsApp is on by default and stops while the kitchen has it set to Inactive (AJ, 2026-10-13)", async () => {
    const t = await makeTeam();
    await prisma.user.update({ where: { id: t.owner.id }, data: { phone: "08860756024" } });
    await makeOrder(t.org.id, t.sales.id, new Date("2026-12-05"));
    expect(await prisma.whatsAppMessage.count({ where: { organizationId: t.org.id } })).toBe(1);

    await setChannelActive(t.org.id, "whatsapp", false);
    await makeOrder(t.org.id, t.sales.id, new Date("2026-12-06"));
    expect(await prisma.whatsAppMessage.count({ where: { organizationId: t.org.id } })).toBe(1);

    await setChannelActive(t.org.id, "whatsapp", true);
    await makeOrder(t.org.id, t.sales.id, new Date("2026-12-07"));
    expect(await prisma.whatsAppMessage.count({ where: { organizationId: t.org.id } })).toBe(2);

    // One message switched off (New Order) sends nothing for new orders while the rest stay on.
    await setChannelMessages(t.org.id, "whatsapp", { waNewOrder: false });
    await makeOrder(t.org.id, t.sales.id, new Date("2026-12-08"));
    expect(await prisma.whatsAppMessage.count({ where: { organizationId: t.org.id } })).toBe(2);
  });

  it("sends no WhatsApp when the owner has no phone", async () => {
    const t = await makeTeam();
    await makeOrder(t.org.id, t.sales.id, new Date("2026-12-05"));
    expect(await prisma.notification.count({ where: { organizationId: t.org.id, channel: "WHATSAPP" } })).toBe(0);
  });

  it("tells the owner about tomorrow's events once, and about overdue payments on Mondays only", async () => {
    const t = await makeTeam();
    await prisma.user.update({ where: { id: t.owner.id }, data: { phone: "8860756024" } });
    const monday = new Date("2026-12-07T04:00:00Z"); // 9:30 am IST, a Monday
    await makeOrder(t.org.id, t.sales.id, new Date("2026-12-08T00:00:00Z"));
    await prisma.notification.deleteMany({ where: { organizationId: t.org.id } });

    await runDueNotifications(monday);
    await runDueNotifications(monday);
    const summary = await prisma.notification.findMany({ where: { organizationId: t.org.id, event: "event.tomorrow_summary" } });
    expect(summary).toHaveLength(1);
    expect(JSON.stringify(summary[0].payload)).toContain("Asha Rao");

    const order = await makeOrder(t.org.id, t.sales.id, new Date("2026-12-20T00:00:00Z"));
    await prisma.order.update({ where: { id: order.id }, data: { eventStartDate: new Date("2026-12-01T00:00:00Z"), eventEndDate: new Date("2026-12-01T00:00:00Z") } });
    await runDueNotifications(monday);
    await runDueNotifications(monday);
    const digest = await prisma.notification.findMany({ where: { organizationId: t.org.id, event: "payment.overdue_digest" } });
    expect(digest).toHaveLength(1);
    expect(JSON.stringify(digest[0].payload)).toContain('"whatsappParams":[1,');

    await runDueNotifications(new Date("2026-12-08T04:00:00Z")); // Tuesday: summary only for events on the 9th
    expect(await prisma.notification.count({ where: { organizationId: t.org.id, event: "payment.overdue_digest" } })).toBe(1); // none added on a Tuesday
  });

  it("overdue payment: the Owner and Accounts get one in-app alert the day after the event; a Manager only once the Admin grants payment details; cancelled orders none (AJ, 2026-10-12, 2026-10-17)", async () => {
    const t = await makeTeam();
    const manager = await t.addMember("manager");
    const event = new Date("2026-12-01T00:00:00Z");
    const order = await makeOrder(t.org.id, t.sales.id, event);
    const cancelled = await makeOrder(t.org.id, t.sales.id, event);
    await prisma.order.update({ where: { id: cancelled.id }, data: { status: "CANCELLED" } });
    await prisma.notification.deleteMany({ where: { organizationId: t.org.id } });
    const now = new Date("2026-12-02T06:00:00Z"); // 11:30 am in India, the day after

    await runDueNotifications(now);
    await runDueNotifications(now);
    const alerts = (await rows(t.org.id, "payment.overdue_team")).filter((n) => n.channel === "IN_APP");
    // Only the people who collect the money and may see payment figures: Owner and Accounts. The message carries the unpaid amount, so a Manager
    // (who holds no payment-details right by default) is not told (Roles & Permissions redesign, AJ 2026-10-17).
    expect(alerts.map((n) => n.recipientUserId).sort()).toEqual([t.owner.id, t.accounts.id].sort());
    expect(alerts.some((n) => n.recipientUserId === manager.id)).toBe(false);
    expect(JSON.stringify(alerts[0].payload)).toContain(order.id);
    expect(alerts.some((n) => JSON.stringify(n.payload).includes(cancelled.id))).toBe(false);
  });

  it("a paid plan that ended: told it has ended with the days left to renew, warned on the last day, told it is paused after 7 days (AJ, 2026-10-12)", async () => {
    const t = await makeTeam();
    const plan = await prisma.subscriptionPlan.create({ data: { code: `grace-${crypto.randomUUID().slice(0, 8)}`, name: "Grace Plan", maxCustomers: 5, maxUsers: 3, maxEvents: 9, maxOrders: 11, priceMonthly: 700, priceAnnual: 7000 } });
    const ends = new Date("2026-12-01T06:00:00Z");
    await prisma.subscription.create({ data: { organizationId: t.org.id, subscriptionPlanId: plan.id, status: "ACTIVE", currentPeriodEnd: ends } });
    const at = (days: number) => new Date(ends.getTime() + days * 86_400_000);
    const alerts = async () => (await rows(t.org.id, "system.alert")).filter((n) => n.channel === "IN_APP" && n.recipientUserId === t.owner.id).map((n) => String((n.payload as { title?: string }).title));

    await runDueNotifications(at(2));
    await runDueNotifications(at(2));
    expect(await alerts()).toEqual(["Payment overdue: your plan has ended"]); // once
    expect(JSON.stringify((await rows(t.org.id, "system.alert"))[0].payload)).toContain("5 days left");
    await runDueNotifications(at(6));
    await runDueNotifications(at(8));
    expect((await alerts()).sort()).toEqual(["Last day to renew", "Payment overdue: your plan has ended", "Your account is paused"].sort());
    await prisma.subscription.deleteMany({ where: { organizationId: t.org.id } });
    await prisma.subscriptionPlan.delete({ where: { id: plan.id } });
  });

  it("'sent to kitchen' tells the Kitchen team and the customer", async () => {
    const t = await makeTeam();
    const order = await makeOrder(t.org.id, t.sales.id, new Date("2026-12-05"));
    await recordStatusChange({ organizationId: t.org.id, orderId: order.id, subject: "ORDER", fromStatus: "APPROVED", toStatus: "SENT_TO_KITCHEN", source: "AUTOMATIC" });

    const kitchen = (await rows(t.org.id, "order.sent_to_kitchen")).map((n) => n.recipientUserId);
    expect(kitchen).toContain(t.kitchen.id);
    expect((await rows(t.org.id, "order.status_changed")).some((n) => n.channel === "EMAIL")).toBe(true);
  });

  it("a menu-approval step alone does not message the customer", async () => {
    const t = await makeTeam();
    const order = await makeOrder(t.org.id, t.sales.id, new Date("2026-12-05"));
    await recordStatusChange({ organizationId: t.org.id, orderId: order.id, subject: "MENU_APPROVAL", toStatus: "SENT_TO_CUSTOMER", source: "AUTOMATIC" });
    expect(await rows(t.org.id, "order.status_changed")).toHaveLength(0);
  });

  // Dates in 2031 on purpose: the counts below are across every kitchen in the database, so test orders around today in a dev database must not add to them.
  it("reminders go out once: 1 day before reaches the customer and the kitchen, a second run adds nothing", async () => {
    const t = await makeTeam();
    await makeOrder(t.org.id, t.sales.id, new Date("2031-12-05"));
    const now = new Date("2031-12-04T06:00:00Z"); // 11:30 in India, the day before

    const first = await runDueNotifications(now);
    expect(first.eventReminders).toBe(1);
    const reminders = await rows(t.org.id, "event.reminder");
    expect(reminders.some((n) => n.channel === "EMAIL" && n.recipientEmail === "asha@example.test")).toBe(true);
    expect(reminders.some((n) => n.channel === "IN_APP" && n.recipientUserId === t.kitchen.id)).toBe(true);

    const count = reminders.length;
    expect((await runDueNotifications(now)).eventReminders).toBe(0);
    expect(await rows(t.org.id, "event.reminder")).toHaveLength(count);
  });

  it("2 days before reminds the customer only; an unpaid balance 3 days out sends one payment notice", async () => {
    const t = await makeTeam();
    await makeOrder(t.org.id, t.sales.id, new Date("2031-12-06"));
    const result = await runDueNotifications(new Date("2031-12-04T06:00:00Z"));
    expect(result.eventReminders).toBe(1);
    expect((await rows(t.org.id, "event.reminder")).some((n) => n.channel === "IN_APP")).toBe(false);

    await makeOrder(t.org.id, t.sales.id, new Date("2031-12-07"));
    expect((await runDueNotifications(new Date("2031-12-04T06:00:00Z"))).paymentDue).toBe(1);
    expect(await rows(t.org.id, "payment.due")).not.toHaveLength(0);
  });
});

describe("lead emails to the team (2026-10-11)", () => {
  it("a new lead is emailed to every team member once, and an unfinished booking is emailed once after 30 idle minutes", async () => {
    const t = await makeTeam();
    const customer = await createCustomer(t.org.id, { name: "Lead Person", phone: `98${Math.floor(10000000 + Math.random() * 89999999)}`, email: "lead@example.test", isEnquiry: true, leadSource: "STOREFRONT" });
    await onNewLead(t.org.id, customer.id);
    const lead = (await rows(t.org.id, "lead.new")).filter((n) => n.channel === "EMAIL");
    expect(lead.map((n) => n.recipientEmail).sort()).toEqual([t.owner, t.sales, t.kitchen, t.accounts].map((u) => `${u.name}-${u.email.split("-").slice(1).join("-")}`).sort());
    expect(lead.every((n) => n.logs[0].status !== "skipped")).toBe(true);

    const draft = await prisma.storefrontDraft.create({ data: { organizationId: t.org.id, customerId: customer.id, data: {}, lastActivityAt: new Date(Date.now() - 40 * 60_000) } });
    const fresh = await prisma.storefrontDraft.create({ data: { organizationId: t.org.id, customerId: customer.id, data: {}, lastActivityAt: new Date() } });
    const first = await runDueNotifications();
    expect(first.incompleteBookings).toBeGreaterThanOrEqual(1);
    const incomplete = (await rows(t.org.id, "lead.incomplete_booking")).filter((n) => n.channel === "EMAIL");
    expect(incomplete).toHaveLength(4);
    expect(JSON.stringify(incomplete[0].payload)).toContain(draft.id);
    expect(JSON.stringify(incomplete[0].payload)).not.toContain(fresh.id);

    await runDueNotifications();
    expect((await rows(t.org.id, "lead.incomplete_booking")).filter((n) => n.channel === "EMAIL")).toHaveLength(4);
  });
});

describe("system alerts, trial notices and opt-out (2026-10-04)", () => {
  it("a plan change tells the whole team", async () => {
    const t = await makeTeam();
    const { onPlanChanged } = await import("@/modules/notifications/triggers");
    await onPlanChanged(t.org.id, "Professional", "Trial");

    const alerts = (await rows(t.org.id, "system.alert")).filter((n) => n.channel === "IN_APP");
    expect(alerts.map((n) => n.recipientUserId).sort()).toEqual([t.owner.id, t.sales.id, t.kitchen.id, t.accounts.id].sort());
    expect(JSON.stringify(alerts[0].payload)).toContain("Trial to Professional");
    // Platform staff change plans in Ops, so no platform-side alert is created here any more.
    expect(await rows(t.org.id, "caterer.plan_changed")).toHaveLength(0);
  });

  it("suspending a kitchen tells its team", async () => {
    const t = await makeTeam();
    const { onTenantStatusChanged } = await import("@/modules/notifications/triggers");
    await onTenantStatusChanged(t.org.id, "SUSPENDED");
    expect((await rows(t.org.id, "system.alert")).some((n) => JSON.stringify(n.payload).includes("suspended"))).toBe(true);
    expect(await rows(t.org.id, "caterer.suspended")).toHaveLength(0);
  });

  it("trial notices go out 3 days and 1 day before the end, once each", async () => {
    const t = await makeTeam();
    const plan = await prisma.subscriptionPlan.create({ data: { code: `trial-${crypto.randomUUID().slice(0, 8)}`, name: "Trial test", isTrial: true, trialDurationDays: 7 } });
    await prisma.subscription.create({ data: { organizationId: t.org.id, subscriptionPlanId: plan.id, status: "TRIALING", startDate: new Date("2026-11-27"), trialEndsAt: new Date("2026-12-04T10:00:00Z") } });
    try {
      const now3 = new Date("2026-12-01T06:00:00Z");
      expect((await runDueNotifications(now3)).trialNotices).toBe(1);
      expect((await runDueNotifications(now3)).trialNotices).toBe(0);
      expect((await runDueNotifications(new Date("2026-12-03T06:00:00Z"))).trialNotices).toBe(1);
      expect((await rows(t.org.id, "system.alert")).some((n) => JSON.stringify(n.payload).includes("ends in 3 days"))).toBe(true);
    } finally {
      await prisma.subscription.deleteMany({ where: { organizationId: t.org.id } });
      await prisma.subscriptionPlan.delete({ where: { id: plan.id } });
    }
  });

  it("with OPS_BILLING on, the local trial notices stop (ops sends them from its own subscription)", async () => {
    const t = await makeTeam();
    const plan = await prisma.subscriptionPlan.create({ data: { code: `trial-${crypto.randomUUID().slice(0, 8)}`, name: "Trial test", isTrial: true, trialDurationDays: 7 } });
    await prisma.subscription.create({ data: { organizationId: t.org.id, subscriptionPlanId: plan.id, status: "TRIALING", startDate: new Date("2026-11-27"), trialEndsAt: new Date("2026-12-04T10:00:00Z") } });
    const saved = { url: process.env.OPS_BASE_URL, event: process.env.OPS_EVENT_SECRET, cmd: process.env.OPS_COMMAND_SECRETS, billing: process.env.OPS_BILLING };
    Object.assign(process.env, { OPS_BASE_URL: "http://127.0.0.1:9", OPS_EVENT_SECRET: "e", OPS_COMMAND_SECRETS: "c", OPS_BILLING: "1" });
    try {
      expect((await runDueNotifications(new Date("2026-12-01T06:00:00Z"))).trialNotices).toBe(0);
      expect((await rows(t.org.id, "system.alert")).some((n) => JSON.stringify(n.payload).includes("ends in 3 days"))).toBe(false);
    } finally {
      for (const [k, v] of [["OPS_BASE_URL", saved.url], ["OPS_EVENT_SECRET", saved.event], ["OPS_COMMAND_SECRETS", saved.cmd], ["OPS_BILLING", saved.billing]] as const) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      await prisma.subscription.deleteMany({ where: { organizationId: t.org.id } });
      await prisma.subscriptionPlan.delete({ where: { id: plan.id } });
    }
  });

  it("customers who opted out get no promotional message, but still get the ones about their order", async () => {
    const t = await makeTeam();
    const order = await makeOrder(t.org.id, t.sales.id, new Date("2026-12-05"));
    const { notifyCustomer } = await import("@/modules/notifications/triggers");
    const { setMarketingOptOut } = await import("@/modules/notifications/opt-out");

    await setMarketingOptOut(order.customerId, false); // consented
    await notifyCustomer({ organizationId: t.org.id, customerId: order.customerId, event: "promotion.offer", email: "asha@example.test", payload: { title: "Offer" } });
    expect(await rows(t.org.id, "promotion.offer")).toHaveLength(1);

    await setMarketingOptOut(order.customerId, true);
    await notifyCustomer({ organizationId: t.org.id, customerId: order.customerId, event: "promotion.offer", email: "asha@example.test", payload: { title: "Offer" } });
    expect(await rows(t.org.id, "promotion.offer")).toHaveLength(1);

    await notifyCustomer({ organizationId: t.org.id, customerId: order.customerId, event: "event.reminder", email: "asha@example.test", payload: { daysBefore: 1 } });
    expect(await rows(t.org.id, "event.reminder")).not.toHaveLength(0);
  });
});

describe("scheduled reminders follow the business's time zone (2026-10-13)", () => {
  it("a New York kitchen gets its 1-day reminder by New York's calendar, an India kitchen by India's", async () => {
    const ny = await makeTeam();
    const india = await makeTeam();
    await setSetting(ny.org.id, "timezone", "America/New_York");
    await makeOrder(ny.org.id, ny.sales.id, new Date("2026-12-05"));
    await makeOrder(india.org.id, india.sales.id, new Date("2026-12-05"));

    // 22:00 UTC on the 4th: still the 4th in New York (5 pm), already the 5th in India (3:30 am).
    await runDueNotifications(new Date("2026-12-04T22:00:00Z"));
    expect(await rows(ny.org.id, "event.reminder")).not.toHaveLength(0);
    expect(await rows(india.org.id, "event.reminder")).toHaveLength(0);
  });

  it("the owner's WhatsApp summary waits for 8 am in the kitchen's own zone", async () => {
    const t = await makeTeam();
    await setSetting(t.org.id, "timezone", "America/New_York");
    await prisma.user.update({ where: { id: t.owner.id }, data: { phone: "8860756024" } });
    await makeOrder(t.org.id, t.sales.id, new Date("2026-12-08"));
    await prisma.notification.deleteMany({ where: { organizationId: t.org.id } });

    await runDueNotifications(new Date("2026-12-07T10:00:00Z")); // 5 am in New York, 3:30 pm in India
    expect(await prisma.notification.count({ where: { organizationId: t.org.id, event: "event.tomorrow_summary" } })).toBe(0);
    await runDueNotifications(new Date("2026-12-07T14:00:00Z")); // 9 am in New York
    expect(await prisma.notification.count({ where: { organizationId: t.org.id, event: "event.tomorrow_summary" } })).toBe(1);
  });
});
