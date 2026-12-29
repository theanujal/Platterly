import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../../../../packages/messages/en.json";
import { prisma } from "@/lib/db";
import { cleanupWorlds, newBusiness, orgIds } from "@/modules/menu-approvals/__tests__/phase2-world";

// #220: who may open the Deleted Orders pages, what they see there, and the Recall action. Real database; only the signed-in person is made up.
const me = vi.hoisted(() => ({ organizationId: "", userId: "", mayDelete: true, orderPrices: true, expenses: true, held: null as string | null }));
vi.mock("@/lib/auth/require-session", () => ({
  requireActiveOrganization: async () => ({ session: { user: { id: me.userId } }, organizationId: me.organizationId }),
  requirePermission: async (wanted: { orders?: string[] }) => {
    if (wanted.orders?.includes("delete") && !me.mayDelete) throw new Error("FORBIDDEN");
  },
  hasPermission: async (wanted: { expenses?: string[] }) => (wanted.expenses ? me.expenses : true),
  sensitiveAccess: async () => ({ orderPrices: me.orderPrices }),
  canSee: async () => me.orderPrices,
}));
vi.mock("@/modules/locations/active-location", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/locations/active-location")>()),
  getActiveLocation: async () => ({ enabled: me.held !== null, locationId: me.held, locked: me.held !== null, canSwitch: false }),
  myHeldLocation: async () => me.held,
}));
vi.mock("next/cache", async (importOriginal) => ({ ...(await importOriginal<object>()), revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => "/orders/deleted",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const messages = (await import("../../../../../packages/messages/en.json")).default;
  return { getLocale: async () => "en", getTranslations: async (namespace?: string) => createTranslator({ locale: "en", messages: messages as never, namespace: namespace as never }) };
});

import DeletedOrderPage from "@/app/(app)/orders/deleted/[id]/page";
import DeletedOrdersPage from "@/app/(app)/orders/deleted/page";
import { recallOrderAction } from "@/app/(app)/orders/actions";
import { createExpense } from "@/modules/expenses/expense";
import { getDeletedOrder } from "@/modules/orders/deleted-orders";
import { deleteOrder, getOrder } from "@/modules/orders/order";

afterEach(async () => {
  await prisma.expense.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.event.deleteMany({ where: { organizationId: { in: orgIds } } });
  await cleanupWorlds();
  Object.assign(me, { mayDelete: true, orderPrices: true, expenses: true, held: null });
});

const text = (el: React.ReactElement) =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale: "en", timeZone: "Asia/Kolkata", messages: en as never, children: el }))
    .replace(/<!-- -->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
const list = async () => text(await DeletedOrdersPage());
const detail = async (id: string) => text(await DeletedOrderPage({ params: Promise.resolve({ id }) }));
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

/** A kitchen with one deleted order of 40,000 (100 guests at 400) and one live order; the made-up person is its owner. */
async function seed() {
  const b = await newBusiness();
  const { order } = await b.makeOrder();
  const live = await b.makeOrder();
  await prisma.order.update({ where: { id: order.id }, data: { notes: "Ring the back door", kitchenNotes: "No onion" } });
  await prisma.eventStaffCount.create({ data: { organizationId: b.org.id, eventId: (await prisma.event.findFirstOrThrow({ where: { orderId: order.id } })).id, duty: "SERVING", count: 7 } });
  await createExpense(b.org.id, order.id, { category: "FOOD", amount: 1234, spentAt: new Date("2026-12-05"), supplierName: "Fresh Mart" }, b.owner.user.id);
  await prisma.statusChange.create({ data: { organizationId: b.org.id, orderId: order.id, subject: "ORDER", toStatus: "APPROVED", source: "MANUAL", reason: "Agreed by phone" } });
  await deleteOrder(b.org.id, order.id, b.owner.user.id);
  Object.assign(me, { organizationId: b.org.id, userId: b.owner.user.id });
  const amount = Number((await getDeletedOrder(b.org.id, order.id))!.total).toLocaleString("en-IN");
  return { b, id: order.id, number: order.orderNumber!, live: live.order, amount };
}

describe("Deleted Orders pages (#220)", () => {
  it("the list shows the deleted order with who deleted it, and not the live one", async () => {
    const { number, live, amount } = await seed();
    const page = await list();
    expect(page).toContain(number);
    expect(page).toContain("by owner");
    expect(page).toContain(amount);
    expect(page).toContain("Recall");
    expect(page).not.toContain(live.orderNumber!);
  });

  it("the page of one order shows its details, and nothing to change them with", async () => {
    const { id, number, amount } = await seed();
    const page = await detail(id);
    for (const part of [number, "Order for Anoop", "This order is read-only", "by owner", "Dinner", "Ring the back door", "No onion", "Serving", "7", "Fresh Mart", "1,234", amount]) expect(page).toContain(part);
    for (const control of ["Save", "Edit", "Delete Order", "Create Invoice"]) expect(page).not.toContain(control);
    expect((await getDeletedOrder(me.organizationId, id))!.history.map((entry) => entry.reason)).toContain("Agreed by phone"); // its history is read too
  });

  it("without the order-prices right no amount is on either page; without the expenses right no expense", async () => {
    const { id, amount } = await seed();
    Object.assign(me, { orderPrices: false, expenses: false });
    const [all, one] = [await list(), await detail(id)];
    for (const page of [all, one]) {
      expect(page).not.toContain(amount);
      expect(page).not.toMatch(/₹|Amount|Subtotal/);
    }
    expect(one).not.toMatch(/1,234|Fresh Mart|Expenses/);
  });

  it("needs the delete right for both pages and for Recall", async () => {
    const { id } = await seed();
    me.mayDelete = false;
    await expect(list()).rejects.toThrow("FORBIDDEN");
    await expect(detail(id)).rejects.toThrow("FORBIDDEN");
    await expect(recallOrderAction(id, inDays(20))).rejects.toThrow("FORBIDDEN");
    expect(await getOrder(me.organizationId, id)).toBeNull();
  });

  it("a person held to another location sees nothing and cannot recall it, even by address", async () => {
    const { b, id, number } = await seed();
    const branch = await prisma.branch.create({ data: { organizationId: b.org.id, name: "Main", isDefault: true } });
    me.held = (await prisma.kitchen.create({ data: { organizationId: b.org.id, branchId: branch.id, name: "South" } })).id;
    expect(await list()).not.toContain(number);
    await expect(detail(id)).rejects.toThrow("NOT_FOUND");
    expect(await recallOrderAction(id, inDays(20))).toEqual({ ok: false, error: "This order is no longer in Deleted Orders." });
    expect(await getOrder(b.org.id, id)).toBeNull();
  });

  it("a live order has no deleted page", async () => {
    const { live } = await seed();
    await expect(detail(live.id)).rejects.toThrow("NOT_FOUND");
  });

  it("Recall answers a bad or past date in words, then brings the order back once", async () => {
    const { id } = await seed();
    for (const bad of ["", "tomorrow", "20-12-2027"]) expect(await recallOrderAction(id, bad)).toEqual({ ok: false, error: en.orders.errors.startDateRequired });
    expect(await recallOrderAction(id, "2020-01-01")).toEqual({ ok: false, error: en.orders.form.errors.dateInPast });
    expect(await recallOrderAction(id, inDays(20))).toEqual({ ok: true });
    expect((await getOrder(me.organizationId, id))!.eventStartDate.toISOString().slice(0, 10)).toBe(inDays(20));
    expect(await recallOrderAction(id, inDays(21))).toEqual({ ok: false, error: en.orders.errors.alreadyRecalled });
  });
});
