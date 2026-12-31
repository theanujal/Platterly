import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "@/lib/db";
import { createOrder } from "@/modules/orders/order";
import { createCustomer } from "@/modules/customers/customer";
import { recordPayment } from "../payment";
import { roundCash } from "../payment-math";

/** W8 Task 6 (Sharath, 2026-12-31: "save the exact bill with a cash note"): in Canada and Australia cash is rounded to 5 cents. */
const orgIds: string[] = [];
const userIds: string[] = [];

afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.notification.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.payment.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.invoice.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.order.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.customer.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = 0;
  userIds.length = 0;
});

/** An approved order whose total is `total`, in a kitchen of that country. */
async function orderOf(countryCode: "IN" | "CA" | "AU" | "US", total: number) {
  const currency = { IN: "INR", CA: "CAD", AU: "AUD", US: "USD" }[countryCode];
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Cash Kitchen", slug: `cash-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date(), countryCode, currency } });
  orgIds.push(org.id);
  const actor = await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Team", email: `t-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(actor.id);
  const customer = await createCustomer(org.id, { name: "Pat Lee", phone: countryCode === "IN" ? "9876543210" : countryCode === "AU" ? "+61412345678" : "+14165550123" }, actor.id);
  const order = await createOrder(org.id, { customerId: customer.id, eventStartDate: new Date("2027-02-05"), eventEndDate: new Date("2027-02-05") }, actor.id);
  await prisma.order.update({ where: { id: order.id }, data: { total, status: "APPROVED" } });
  return { orgId: org.id, orderId: order.id };
}
const pay = (o: { orgId: string; orderId: string }, amount: number, method: "CASH" | "CARD") => recordPayment({ organizationId: o.orgId, orderId: o.orderId, amount, type: "FINAL", method });
const orderMoney = (orderId: string) => prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { paymentStatus: true, balance: true, advance: true } });

describe("cash rounding (CA, AU)", () => {
  it("roundCash rounds to the nearest step; no step leaves the amount", () => {
    expect(roundCash(100.03, 0.05)).toBe(100.05);
    expect(roundCash(100.02, 0.05)).toBe(100);
    expect(roundCash(100.07, 0.05)).toBe(100.05);
    expect(roundCash(100.08, 0.05)).toBe(100.1);
    expect(roundCash(100.05, 0.05)).toBe(100.05);
    expect(roundCash(100.03, null)).toBe(100.03);
  });

  it("Canada: 100.05 cash on a 100.03 bill saves the exact bill with a note, and the order is paid", async () => {
    const o = await orderOf("CA", 100.03);
    const payment = await pay(o, 100.05, "CASH");
    expect(Number(payment.amount)).toBe(100.03);
    expect(payment.note).toMatch(/^Cash rounded: received .*100\.05$/);
    expect(await orderMoney(o.orderId)).toMatchObject({ paymentStatus: "PAID" });
    expect(Number((await orderMoney(o.orderId)).balance)).toBe(0);
    // The customer's receipt is for the exact bill and says what was handed over.
    const receipt = await prisma.invoice.findUniqueOrThrow({ where: { receiptForPaymentId: payment.id } });
    expect(Number(receipt.total)).toBe(100.03);
    expect(receipt.notes).toMatch(/Cash rounded: received .*100\.05/);
  });

  it("Australia: 100.00 cash on a 100.02 bill saves 100.02 with a note", async () => {
    const o = await orderOf("AU", 100.02);
    const payment = await pay(o, 100, "CASH");
    expect(Number(payment.amount)).toBe(100.02);
    expect(payment.note).toMatch(/^Cash rounded: received .*100\.00$/);
    expect((await orderMoney(o.orderId)).paymentStatus).toBe("PAID");
  });

  it("a bill already on 5 cents is saved as paid, to the cent, with no note", async () => {
    const o = await orderOf("CA", 100.05);
    const payment = await pay(o, 100.05, "CASH");
    expect([Number(payment.amount), payment.note]).toEqual([100.05, null]);
  });

  it("card never rounds: 100.05 by card on a 100.03 bill is refused", async () => {
    const o = await orderOf("CA", 100.03);
    await expect(pay(o, 100.05, "CARD")).rejects.toMatchObject({ key: "payments.errors.overBalance" });
  });

  it("a part payment in cash is saved as typed", async () => {
    const o = await orderOf("CA", 100.03);
    const payment = await pay(o, 50, "CASH");
    expect([Number(payment.amount), payment.note]).toEqual([50, null]);
    expect((await orderMoney(o.orderId)).paymentStatus).toBe("PARTIALLY_PAID");
  });

  it("India and the US do not round: cash over the balance is refused as today", async () => {
    for (const code of ["IN", "US"] as const) {
      const o = await orderOf(code, 100.03);
      await expect(pay(o, 100.05, "CASH"), code).rejects.toMatchObject({ key: "payments.errors.overBalance" });
    }
  });
});
