import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "@/lib/db";
import { createOrder } from "@/modules/orders/order";
import { createCustomer } from "@/modules/customers/customer";
import { setSetting } from "@/lib/settings/settings";
import { encryptSecret } from "../secret-box";
import { PaymentError, recordPayment } from "../payment";
import { createPaymentLink, resolvePaymentLink } from "../payment-links";
import { getPaymentSettingsView, saveAdvancePercent, saveRazorpay, saveUpi, setMethodEnabled, PaymentSettingsError } from "../payment-settings";

/** W8: a kitchen abroad offers no online way to pay (Razorpay, UPI, pay links); India stays as it is. */
const orgIds: string[] = [];
const userIds: string[] = [];

afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.notification.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.payment.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.paymentLink.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.invoice.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.order.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.customer.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = 0;
  userIds.length = 0;
});

/** A kitchen with Razorpay keys, a UPI id and both switches on, saved straight into settings (as a kitchen set up before W8 would have). */
async function kitchenWithOnlinePayments(countryCode: "IN" | "US") {
  const org = await prisma.organization.create({
    data: { id: crypto.randomUUID(), name: "Abroad Pay Kitchen", slug: `pay-ab-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date(), countryCode, currency: countryCode === "IN" ? "INR" : "USD" },
  });
  orgIds.push(org.id);
  await setSetting(org.id, "payments.razorpay", { keyId: "rzp_test_ABCDEF1234", keySecret: encryptSecret("s"), webhookSecret: encryptSecret("w") });
  await setSetting(org.id, "payments.upi", { upiId: "kitchen@okhdfc", payeeName: "Kitchen" });
  await setSetting(org.id, "payments.enabled", { razorpay: true, upi: true });
  const actor = await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Team", email: `t-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(actor.id);
  const customer = await createCustomer(org.id, { name: "Pat Lee", phone: countryCode === "IN" ? "9876543210" : "+12125550123", email: "pat@example.test" }, actor.id);
  const order = await createOrder(
    org.id,
    {
      customerId: customer.id,
      eventStartDate: new Date("2027-02-05"),
      eventEndDate: new Date("2027-02-05"),
      totalParticipants: 100,
      adultCount: 1,
      individualPricingEnabled: true,
      mealPlanEntries: [{ date: new Date("2027-02-05"), mealType: "DINNER", price: 1000 }],
      taxExtra: false,
    },
    actor.id,
  );
  return { org, order };
}

describe("online payments abroad", () => {
  it("offers no online way in the US, even with keys, a UPI id and both switches saved", async () => {
    const { org } = await kitchenWithOnlinePayments("US");
    const view = await getPaymentSettingsView(org.id);
    expect(view).toMatchObject({ onlineOffered: false, razorpay: { connected: true, enabled: false }, upi: { enabled: false }, customersCanPay: false });
  });

  it("India with the same data is as before", async () => {
    const { org } = await kitchenWithOnlinePayments("IN");
    const view = await getPaymentSettingsView(org.id);
    expect(view).toMatchObject({ onlineOffered: true, razorpay: { connected: true, enabled: true }, upi: { enabled: true }, customersCanPay: true });
  });

  it("refuses to save keys, a UPI id or switch a method on abroad; switching off still works", async () => {
    const { org } = await kitchenWithOnlinePayments("US");
    await expect(saveRazorpay(org.id, { keyId: "rzp_test_ABCDEF9999", keySecret: "x", webhookSecret: "y" })).rejects.toBeInstanceOf(PaymentSettingsError);
    await expect(saveUpi(org.id, { upiId: "other@okhdfc", payeeName: "Kitchen" })).rejects.toBeInstanceOf(PaymentSettingsError);
    await expect(setMethodEnabled(org.id, "razorpay", true)).rejects.toBeInstanceOf(PaymentSettingsError);
    await expect(setMethodEnabled(org.id, "upi", false)).resolves.toBeUndefined();
  });

  it("refuses the Advance % abroad (only online payments use it); India still saves it (W8 Task 5)", async () => {
    const us = await kitchenWithOnlinePayments("US");
    await expect(saveAdvancePercent(us.org.id, 30)).rejects.toBeInstanceOf(PaymentSettingsError);
    const india = await kitchenWithOnlinePayments("IN");
    await saveAdvancePercent(india.org.id, 30);
    expect((await getPaymentSettingsView(india.org.id)).advancePercent).toBe(30);
  });

  it("makes no payment link abroad; India still gets one", async () => {
    const us = await kitchenWithOnlinePayments("US");
    const refused = createPaymentLink({ organizationId: us.org.id, orderId: us.order.id, kind: "BALANCE" });
    await expect(refused).rejects.toBeInstanceOf(PaymentError);
    await expect(refused).rejects.toMatchObject({ key: "payments.errors.notOfferedAbroad" });

    const india = await kitchenWithOnlinePayments("IN");
    const { url } = await createPaymentLink({ organizationId: india.org.id, orderId: india.order.id, kind: "BALANCE" });
    expect(url).toContain("/pay/");
  });

  it("records cash abroad but refuses UPI and net banking there; India still takes UPI", async () => {
    const us = await kitchenWithOnlinePayments("US");
    await prisma.order.update({ where: { id: us.order.id }, data: { status: "APPROVED" } });
    for (const method of ["UPI", "NET_BANKING"] as const) {
      await expect(recordPayment({ organizationId: us.org.id, orderId: us.order.id, amount: 100, type: "ADVANCE", method })).rejects.toMatchObject({ key: "payments.errors.methodNotOffered" });
    }
    await expect(recordPayment({ organizationId: us.org.id, orderId: us.order.id, amount: 100, type: "ADVANCE", method: "CASH" })).resolves.toMatchObject({ method: "CASH" });

    const india = await kitchenWithOnlinePayments("IN");
    await expect(recordPayment({ organizationId: india.org.id, orderId: india.order.id, amount: 100, type: "ADVANCE", method: "UPI" })).resolves.toMatchObject({ method: "UPI" });
  });

  it("a link made before the kitchen moved abroad offers neither Razorpay nor UPI", async () => {
    const { org, order } = await kitchenWithOnlinePayments("IN");
    const { url } = await createPaymentLink({ organizationId: org.id, orderId: order.id, kind: "BALANCE" });
    await prisma.organization.update({ where: { id: org.id }, data: { countryCode: "US", currency: "USD" } });
    expect(await resolvePaymentLink(url.split("/pay/")[1])).toMatchObject({ razorpayKeyId: null, upi: null });
  });
});
