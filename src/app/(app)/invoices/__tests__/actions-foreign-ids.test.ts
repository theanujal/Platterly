import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { createCustomer } from "@/modules/customers/customer";
import { createOrder } from "@/modules/orders/order";
import { recordPayment } from "@/modules/payments/payment";

// #156: a tampered request with another kitchen's order or payment id is refused, never a crash, and writes nothing. Real database; only the sign-in is stubbed.
const me = vi.hoisted(() => ({ organizationId: "", userId: "" }));
vi.mock("@/lib/auth/require-session", () => ({
  requireActiveOrganization: async () => ({ session: { user: { id: me.userId, name: "Owner" } }, organizationId: me.organizationId }),
  requirePermission: async () => undefined,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));

import { confirmPaymentAction, createPaymentLinkAction, recordPaymentAction, rejectPaymentAction } from "../actions";

const ids = { mine: crypto.randomUUID(), other: crypto.randomUUID(), user: crypto.randomUUID() };
let orderId = "";
let paymentId = "";

beforeAll(async () => {
  for (const id of [ids.mine, ids.other]) await prisma.organization.create({ data: { id, name: "Foreign Id Test", slug: `fid-${id.slice(0, 8)}`, createdAt: new Date() } });
  await prisma.user.create({ data: { id: ids.user, name: "Owner", email: `fid-${ids.user}@example.test`, emailVerified: true } });
  await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: ids.mine, userId: ids.user, role: "owner", createdAt: new Date() } });
  Object.assign(me, { organizationId: ids.mine, userId: ids.user });
  const customer = await createCustomer(ids.other, { name: "Other Customer", phone: "9876543210", email: "" }, ids.user);
  const day = new Date("2027-02-05");
  const order = await createOrder(ids.other, { customerId: customer.id, eventStartDate: day, eventEndDate: day, totalParticipants: 10, adultCount: 1, individualPricingEnabled: true, mealPlanEntries: [{ date: day, mealType: "DINNER", price: 1000 }], taxExtra: false }, ids.user);
  orderId = order.id;
  paymentId = (await recordPayment({ organizationId: ids.other, orderId, amount: 100, type: "ADVANCE", method: "UPI", source: "UPI_QR" })).id;
});

afterAll(async () => {
  const organizationId = { in: [ids.mine, ids.other] };
  await prisma.auditLog.deleteMany({ where: { organizationId } });
  await prisma.notification.deleteMany({ where: { organizationId } });
  await prisma.payment.deleteMany({ where: { organizationId } });
  await prisma.paymentLink.deleteMany({ where: { organizationId } });
  await prisma.order.deleteMany({ where: { organizationId } });
  await prisma.customer.deleteMany({ where: { organizationId } });
  await prisma.organization.deleteMany({ where: { id: organizationId } });
  await prisma.user.deleteMany({ where: { id: ids.user } });
});

describe("another kitchen's id in a payment action", () => {
  it("is refused with a plain message and changes nothing", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const refused = { ok: false, error: "orders.errors.somethingWrong" };
    expect(await recordPaymentAction({ orderId, amount: 100, type: "PARTIAL", method: "CASH", receivedAt: "", reference: "", sendReceipt: false })).toEqual(refused);
    expect(await createPaymentLinkAction({ orderId, kind: "BALANCE", send: false })).toEqual(refused);
    expect(await confirmPaymentAction(paymentId, false)).toEqual(refused);
    expect(await rejectPaymentAction(paymentId)).toEqual(refused);
    quiet.mockRestore();
    expect(await prisma.payment.findMany({ where: { orderId }, select: { id: true, status: true } })).toEqual([{ id: paymentId, status: "PENDING" }]);
    expect(await prisma.paymentLink.count({ where: { orderId } })).toBe(0);
  });
});
