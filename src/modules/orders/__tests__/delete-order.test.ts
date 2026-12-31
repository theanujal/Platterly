import { afterEach, describe, expect, it } from "vitest";
import { prisma, prismaWithDeleted } from "@/lib/db";
import { issueToken } from "@/lib/secure-access/token";
import { createExpense, listExpenses } from "@/modules/expenses/expense";
import { createInventoryItem } from "@/modules/inventory/inventory";
import { generateInvoiceFromOrder } from "@/modules/invoices/invoice";
import { resolveApprovalLink, sendMenuForApproval } from "@/modules/menu-approvals/approval-link";
import { cleanupWorlds, newBusiness, orgIds } from "@/modules/menu-approvals/__tests__/phase2-world";
import { deleteOrder, getOrder } from "@/modules/orders/order";
import { createPaymentLink, resolvePaymentLink } from "@/modules/payments/payment-links";
import { recordPayment } from "@/modules/payments/payment";
import { convertQuotationToOrder } from "@/modules/quotations/quotation";

// #220: a delete marks the order and keeps everything it holds. Real database, nothing mocked.

afterEach(async () => {
  const inOrgs = { where: { organizationId: { in: orgIds } } };
  await prisma.invoice.deleteMany(inOrgs);
  await prisma.payment.deleteMany(inOrgs);
  await prisma.expense.deleteMany(inOrgs);
  await prisma.event.deleteMany(inOrgs);
  await prisma.order.deleteMany(inOrgs);
  await prisma.quotation.deleteMany(inOrgs);
  await prisma.inventory.deleteMany(inOrgs);
  await prisma.staffMember.deleteMany(inOrgs);
  await cleanupWorlds();
});

const tokenOf = (url: string) => url.split("/").pop()!;
const refusal = (promise: Promise<unknown>) => promise.then(() => null, (error: Error & { key?: string }) => error);

describe("deleteOrder marks the order and keeps it (#220)", () => {
  it("keeps the order with its meals, event, staff and expenses, and hides them", async () => {
    const b = await newBusiness();
    const { order } = await b.makeOrder();
    const event = await prisma.event.findFirstOrThrow({ where: { orderId: order.id } });
    const mani = await prisma.staffMember.create({ data: { organizationId: b.org.id, name: "Mani" } });
    await prisma.staffAssignment.create({ data: { organizationId: b.org.id, eventId: event.id, staffMemberId: mani.id, duty: "SERVING" } });
    await createExpense(b.org.id, order.id, { category: "FOOD", amount: 200, spentAt: new Date("2026-12-05") }, b.owner.user.id);

    await deleteOrder(b.org.id, order.id, b.owner.user.id);

    expect(await getOrder(b.org.id, order.id)).toBeNull();
    expect(await listExpenses(b.org.id)).toEqual([]);
    const kept = await prismaWithDeleted.order.findUniqueOrThrow({ where: { id: order.id }, include: { mealPlanEntries: true, expenses: true, events: { include: { staffAssignments: true, menuSelection: true } } } });
    expect(kept.deletedAt).toBeInstanceOf(Date);
    expect(kept.deletedByUserId).toBe(b.owner.user.id);
    expect([kept.orderNumber, Number(kept.total), kept.status]).toEqual([order.orderNumber, Number(order.total), order.status]);
    expect([kept.mealPlanEntries.length, kept.expenses.length, kept.events.length, kept.events[0].staffAssignments.length]).toEqual([1, 1, 1, 1]);
    expect(kept.events[0].menuSelection).not.toBeNull();
    expect(await prisma.auditLog.count({ where: { organizationId: b.org.id, action: "order.delete", recordId: order.id } })).toBe(1);
  });

  it("puts sent stock back once, and a second delete finds nothing", async () => {
    const b = await newBusiness();
    const { order } = await b.makeOrder();
    const paneer = await createInventoryItem(b.org.id, { name: "Paneer", category: "Dairy", unit: "kg" }, b.owner.user.id, 45);
    await prisma.inventoryTransaction.create({ data: { inventoryId: paneer.id, type: "STOCK_OUT", quantity: 5, orderId: order.id } });
    await prisma.order.update({ where: { id: order.id }, data: { stockDeductedAt: new Date(), stockDeductedByUserId: b.owner.user.id } });

    await deleteOrder(b.org.id, order.id, b.owner.user.id);
    expect(await refusal(deleteOrder(b.org.id, order.id, b.owner.user.id))).toBeInstanceOf(Error);

    expect(await prisma.inventoryTransaction.count({ where: { orderId: order.id, type: "STOCK_IN" } })).toBe(1);
    expect(Number((await prisma.inventory.findUniqueOrThrow({ where: { id: paneer.id } })).stockCount)).toBe(50);
    const kept = await prismaWithDeleted.order.findUniqueOrThrow({ where: { id: order.id } });
    expect([kept.stockDeductedAt, kept.stockDeductedByUserId]).toEqual([null, null]); // a recalled order can be sent its stock again
  });

  it("refuses an order with an invoice or a payment, whatever its state, and changes nothing", async () => {
    const b = await newBusiness();
    const draftInvoice = await b.makeOrder();
    await generateInvoiceFromOrder(b.org.id, draftInvoice.order.id);
    const cancelledInvoice = await b.makeOrder();
    const invoice = await generateInvoiceFromOrder(b.org.id, cancelledInvoice.order.id);
    await prisma.invoice.update({ where: { id: invoice.id }, data: { status: "CANCELLED" } });
    const claimed = await b.makeOrder();
    await recordPayment({ organizationId: b.org.id, orderId: claimed.order.id, amount: 100, type: "ADVANCE", method: "UPI", source: "UPI_QR" });

    for (const { order } of [draftInvoice, cancelledInvoice, claimed]) {
      const error = await refusal(deleteOrder(b.org.id, order.id, b.owner.user.id));
      expect(error?.key).toBe("orders.errors.hasInvoiceOrPayment");
      expect((await getOrder(b.org.id, order.id))?.deletedAt).toBeNull();
    }
    expect(await prisma.auditLog.count({ where: { organizationId: b.org.id, action: "order.delete" } })).toBe(0);
  });

  it("an order already Cancelled is refused without telling the person to cancel it", async () => {
    const b = await newBusiness();
    const { order } = await b.makeOrder();
    await generateInvoiceFromOrder(b.org.id, order.id);
    await prisma.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });

    const error = await refusal(deleteOrder(b.org.id, order.id, b.owner.user.id));
    expect(error?.key).toBe("orders.errors.hasInvoiceOrPaymentCancelled");
    expect((await getOrder(b.org.id, order.id))?.deletedAt).toBeNull();
  });

  it("kills the customer's approval, share and payment links, and only this order's", async () => {
    const b = await newBusiness();
    const { order } = await b.makeOrder();
    const other = await b.makeOrder();
    const approval = tokenOf((await sendMenuForApproval(b.org.id, { orderId: order.id }, b.owner.user.id)).url);
    const otherApproval = tokenOf((await sendMenuForApproval(b.org.id, { orderId: other.order.id }, b.owner.user.id)).url);
    const pay = tokenOf((await createPaymentLink({ organizationId: b.org.id, orderId: order.id, kind: "BALANCE" })).url);
    await issueToken({ organizationId: b.org.id, resourceType: "ORDER_SHARE", resourceId: order.id });
    expect((await resolveApprovalLink(approval)).ok).toBe(true);
    expect(await resolvePaymentLink(pay)).not.toBeNull();

    await deleteOrder(b.org.id, order.id, b.owner.user.id);

    expect((await resolveApprovalLink(approval)).ok).toBe(false);
    expect(await resolvePaymentLink(pay)).toBeNull();
    // Revoked, not only hidden: a recall must not bring an old link back to life.
    expect((await prisma.secureAccessToken.findMany({ where: { organizationId: b.org.id, revokedAt: null } })).map((t) => t.token)).toEqual([otherApproval]);
    expect((await resolveApprovalLink(otherApproval)).ok).toBe(true);
  });

  it("a quotation whose order was deleted asks for a recall instead of making a second order", async () => {
    const b = await newBusiness();
    const { order } = await b.makeOrder();
    const day = new Date("2026-12-05");
    const quotation = await prisma.quotation.create({ data: { organizationId: b.org.id, customerId: b.customer.id, eventTypeId: b.eventType.id, status: "ACCEPTED", eventStartDate: day, eventEndDate: day } });
    await prisma.order.update({ where: { id: order.id }, data: { quotationId: quotation.id } });
    await deleteOrder(b.org.id, order.id, b.owner.user.id);

    expect((await refusal(convertQuotationToOrder(b.org.id, quotation.id, b.owner.user.id)))?.key).toBe("quotations.errors.orderDeleted");
    expect(await prismaWithDeleted.order.count({ where: { organizationId: b.org.id } })).toBe(1);
  });

  it("a payment and a delete at the same moment: one wins, never both", async () => {
    const b = await newBusiness();
    for (let round = 0; round < 10; round++) {
      const { order } = await b.makeOrder();
      const pay = () => refusal(recordPayment({ organizationId: b.org.id, orderId: order.id, amount: 100, type: "ADVANCE", method: "CASH", actorUserId: b.owner.user.id }));
      const remove = () => refusal(deleteOrder(b.org.id, order.id, b.owner.user.id));
      await Promise.all(round % 2 ? [pay(), remove()] : [remove(), pay()]);
      const deleted = (await prismaWithDeleted.order.findUniqueOrThrow({ where: { id: order.id } })).deletedAt !== null;
      const payments = await prisma.payment.count({ where: { orderId: order.id } });
      expect([deleted, payments], `round ${round}`).toEqual(deleted ? [true, 0] : [false, 1]);
    }
  });
});
