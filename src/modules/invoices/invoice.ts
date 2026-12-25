import "server-only";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit/audit";
import type { AfterCommit } from "@/lib/after-commit";
import { getSetting } from "@/lib/settings/settings";
import { DEFAULT_GST_RATE, getAutoInvoice, getGstSettings } from "@/modules/payments/payment-settings";
import { menuGuestCount, itemMovesPrice, mealBaseAmount } from "@/modules/orders/meal-pricing";
import { parseCustomCharges, type CustomCharge } from "@/modules/orders/custom-charges";
import { sendInvoiceAutomatically } from "./invoice-send";
import { computeInvoiceStatus, splitInclusiveGst } from "./invoice-status";
import { derivePaymentState, round2 } from "@/modules/payments/payment-math";
import { businessTaxColumns, defaultOrderTax, getTaxSettings } from "@/modules/payments/tax-settings";
import { gstLines, netTotal, orderTaxOf, sameTax } from "@/modules/orders/order-tax";
import type { Order } from "@/generated/prisma/client";
import type { GstType } from "@/generated/prisma/enums";
import { KeyedError } from "@/lib/errors";
import { currencyOf } from "@platterly/contract/money";
import { parseTaxLines, taxOn, type ChargedTaxLine, type TaxLine } from "@platterly/contract/tax";

const INVOICE_TERMS_KEY = "communication.invoiceTerms";
export { DEFAULT_GST_RATE };
// Outdoor catering services.
const DEFAULT_SAC = "996333";

// Keyed (Languages L2): `message` stays the English the mobile API shows; the web's actions word the key in the person's language.
export class InvoiceError extends KeyedError {}

type Db = Prisma.TransactionClient | typeof prisma;

const pad = (n: number) => String(n).padStart(4, "0");

export async function nextInvoiceNumber(organizationId: string, type: "INVOICE" | "RECEIPT", db: Db = prisma): Promise<string> {
  if (type === "INVOICE") {
    const org = await db.organization.update({ where: { id: organizationId }, data: { invoiceNextValue: { increment: 1 } }, select: { invoiceNextValue: true } });
    return `INV-${pad(org.invoiceNextValue - 1)}`;
  }
  const org = await db.organization.update({ where: { id: organizationId }, data: { receiptNextValue: { increment: 1 } }, select: { receiptNextValue: true } });
  return `RCT-${pad(org.receiptNextValue - 1)}`;
}

const MEAL_LABEL: Record<string, string> = { BREAKFAST: "Breakfast", LUNCH: "Lunch", HITEA: "Hi-Tea", DINNER: "Dinner", OTHER: "Other" };
const dayLabel = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

interface DraftLine {
  description: string;
  detail?: string;
  quantity: number;
  rate: number;
}

/** The order's own price rules turned into invoice lines. A final adjustment line guarantees the lines add up to `total`, the order total without its tax on top. */
export function buildInvoiceLines(order: {
  adultCount: number | null;
  totalParticipants: number | null;
  individualPricingEnabled: boolean;
  childrenCharge: number;
  transportationCost: number;
  otherCharges: number;
  customCharges?: CustomCharge[];
  discount: number;
  total: number;
  mealPlanEntries: { date: Date; mealType: string; price: number | null; menuName: string | null; menuPricePerPlate: number | null; items: { name: string; itemType: string; unitPrice: number; quantity: number; isExtra: boolean; addOnType?: string | null }[] }[];
}): DraftLine[] {
  const guests = menuGuestCount(order);
  const lines: DraftLine[] = [];
  for (const entry of order.mealPlanEntries) {
    const meal = { price: entry.price, menuPricePerPlate: entry.menuPricePerPlate, items: [] };
    const base = mealBaseAmount(meal, order.individualPricingEnabled, guests);
    const detail = `${MEAL_LABEL[entry.mealType] ?? entry.mealType}, ${dayLabel(entry.date)}`;
    if (base > 0 || entry.menuName) {
      // The selected menu x the guests (AJ, 2026-10-10): a per-plate price either way, the Menu's or the one typed on the meal under
      // Individual Pricing. Dishes inside the menu are never listed; only the menu, extra items, add-ons and live counters are.
      lines.push({ description: entry.menuName ?? "Catering", detail: `${detail} · ${guests} guests`, quantity: guests, rate: (order.individualPricingEnabled ? entry.price : entry.menuPricePerPlate) ?? 0 });
    }
    for (const item of entry.items) {
      if (!itemMovesPrice(item) || item.unitPrice * item.quantity === 0) continue;
      const kind = item.itemType === "ADD_ON" ? (item.addOnType === "LIVE_COUNTER" ? "Live counter" : "Add-on") : "Extra item";
      lines.push({ description: item.name, detail: `${kind}, ${MEAL_LABEL[entry.mealType] ?? entry.mealType}`, quantity: item.quantity, rate: item.unitPrice });
    }
  }
  if (order.childrenCharge > 0) lines.push({ description: "Children charges", quantity: 1, rate: order.childrenCharge });
  if (order.transportationCost > 0) lines.push({ description: "Transportation", quantity: 1, rate: order.transportationCost });
  if (order.otherCharges > 0) lines.push({ description: "Other charges", quantity: 1, rate: order.otherCharges });
  for (const charge of order.customCharges ?? []) lines.push({ description: charge.label, quantity: 1, rate: charge.amount });
  if (order.discount > 0) lines.push({ description: "Discount", quantity: 1, rate: -order.discount });

  const sum = round2(lines.reduce((s, l) => s + l.quantity * l.rate, 0));
  const gap = round2(order.total - sum);
  if (Math.abs(gap) >= 0.01) lines.push({ description: "Adjustment", quantity: 1, rate: gap });
  return lines;
}

const linesOf = (value: unknown): TaxLine[] => parseTaxLines(value).map(({ name, rate, number }) => ({ name, rate, ...(number ? { number } : {}) }));
const gstOf = (lines: TaxLine[]): { type: GstType; rate: number } => ({ type: lines.some((line) => line.name === "IGST") ? "IGST" : "CGST_SGST", rate: round2(lines.reduce((sum, line) => sum + line.rate, 0)) });

/**
 * Switches an order's tax on or off, or gives it other lines, under the caller's lock on the order (W6). Only the tax moves: the price
 * is taken from the stored total, never worked out again, because it may be frozen. An order from before W6 keeps its total.
 */
async function changeOrderTax(db: Prisma.TransactionClient, order: Order, taxOff: boolean, lines: TaxLine[]) {
  if (!order.taxExtra) return db.order.update({ where: { id: order.id }, data: { taxOff } });
  const charged = taxOn(netTotal(order), lines);
  const [taxTotal, total] = taxOff ? [0, charged.net] : [charged.tax, charged.gross];
  const confirmed = await confirmedPaidForOrder(order.id, db);
  const paid = confirmed > 0 ? confirmed : Number(order.advance);
  if (total < Number(order.total) && paid > total + 0.005) {
    throw taxOff
      ? new InvoiceError("The customer has already paid more than the total without tax.", { key: "invoices.errors.paidOverNet" })
      : new InvoiceError("The customer has already paid more than the new total.", { key: "invoices.errors.paidOverTotal" });
  }
  return db.order.update({
    where: { id: order.id },
    data: { taxOff, taxLines: charged.lines, taxTotal, total, balance: round2(total - paid), ...(confirmed > 0 ? { advance: confirmed, paymentStatus: derivePaymentState(total, confirmed) } : {}) },
  });
}

/** The tax columns of an invoice. On top (W6): the order's own lines. From before W6: India's GST carved out of the total. */
function invoiceTaxColumns(tax: { extra: boolean; net: number; total: number; lines: ChargedTaxLine[] }, india: boolean, gst: { enabled: boolean; rate: number; type: GstType }) {
  if (!tax.extra) return { taxExtra: false, taxLines: [], gstEnabled: gst.enabled, gstType: gst.type, gstRate: gst.rate, ...splitInclusiveGst(tax.total, gst.enabled ? gst.rate : 0, gst.type), total: tax.total };
  const charged = taxOn(tax.net, tax.lines);
  const own = gstOf(tax.lines);
  const amount = (name: string) => (india ? (charged.lines.find((line) => line.name === name)?.amount ?? 0) : 0);
  return { taxExtra: true, taxLines: charged.lines, gstEnabled: india && tax.lines.length > 0, gstType: own.type, gstRate: india ? own.rate : 0, taxableValue: charged.net, cgst: amount("CGST"), sgst: amount("SGST"), igst: amount("IGST"), total: charged.gross };
}

export interface GenerateInvoiceOptions {
  dueDate?: Date | null;
  gstType?: "CGST_SGST" | "IGST";
  gstRate?: number;
  /** Switches the tax of the order, and so of this invoice, on or off; left out, the invoice follows the order (W6). */
  chargeTax?: boolean;
  actorUserId?: string;
}

/**
 * One invoice per order (a Cancelled one does not count). The check and the create run in one transaction under a lock on the
 * order's row, and every caller goes through here, so two requests at once (a double click, two people, the kitchen hand-off racing
 * Create Invoice) cannot both pass the check: the second waits for the first, then finds its invoice and is refused. Pass `db`
 * (a transaction client) to make the invoice part of a larger transaction, such as the hand-off to the kitchen; its number comes
 * from the same transaction, so a rolled-back invoice also gives its number back.
 */
export function generateInvoiceFromOrder(organizationId: string, orderId: string, options: GenerateInvoiceOptions = {}, db?: Prisma.TransactionClient) {
  return db ? generateInvoiceInTransaction(organizationId, orderId, options, db) : prisma.$transaction((tx) => generateInvoiceInTransaction(organizationId, orderId, options, tx));
}

async function generateInvoiceInTransaction(organizationId: string, orderId: string, options: GenerateInvoiceOptions, db: Prisma.TransactionClient) {
  await db.$queryRaw`SELECT "id" FROM "order" WHERE "id" = ${orderId} AND "organizationId" = ${organizationId} FOR UPDATE`;
  const [found, organization, terms, businessTax, abroad] = await Promise.all([
    db.order.findFirstOrThrow({
      where: { id: orderId, organizationId },
      include: { customer: true, mealPlanEntries: { orderBy: [{ date: "asc" }, { mealType: "asc" }], include: { items: { include: { addOn: { select: { type: true } } } }, menu: true } } },
    }),
    db.organization.findUniqueOrThrow({ where: { id: organizationId } }),
    getSetting<string>(organizationId, INVOICE_TERMS_KEY),
    businessTaxColumns(organizationId),
    getTaxSettings(organizationId),
  ]);
  const existing = await db.invoice.findFirst({ where: { organizationId, orderId, type: "INVOICE", status: { not: "CANCELLED" } } });
  if (existing) throw new InvoiceError(`This order already has invoice ${existing.number}.`, { key: "invoices.errors.alreadyInvoiced", params: { number: existing.number } });

  if (Number(found.total) <= 0) throw new InvoiceError("This order has no amount yet, so there is nothing to invoice.", { key: "invoices.errors.nothingToInvoice" });

  const showGst = organization.gstShowOnInvoices === true;
  // The kitchen's saved rate and type (Settings -> Payments) are the defaults; a manual Create Invoice can override them.
  const gstDefaults = await getGstSettings(organizationId);
  const gstRate = showGst ? (options.gstRate ?? gstDefaults.rate) : 0;
  if (gstRate < 0 || gstRate > 28) throw new InvoiceError("GST rate must be between 0 and 28.", { key: "invoices.errors.gstRate" });

  // Tax on or off, and in India another GST rate or type, belong to the order: it changes with its invoice, or neither does.
  const taxOff = options.chargeTax === undefined ? found.taxOff : !options.chargeTax;
  const stored = linesOf(found.taxLines);
  let taxLines = stored;
  if (found.taxExtra && !taxOff) {
    if (options.chargeTax && stored.length === 0) taxLines = await defaultOrderTax(organizationId);
    if (!abroad && (showGst || stored.length > 0) && (options.gstRate !== undefined || options.gstType !== undefined)) {
      const own = gstOf(taxLines);
      taxLines = gstLines(options.gstRate ?? own.rate, options.gstType ?? own.type);
    }
  }
  const taxChanged = taxOff !== found.taxOff || !sameTax(stored, taxLines);
  const order = taxChanged ? { ...found, ...(await changeOrderTax(db, found, taxOff, taxLines)) } : found;
  const total = Number(order.total);
  // A registration number typed in Settings after the order was made still belongs on its invoice.
  const chargedLines = orderTaxOf(order).map((line) => ({ ...line, number: line.number ?? abroad?.lines.find((own) => own.name === line.name)?.number }));
  const tax = invoiceTaxColumns({ extra: order.taxExtra, net: netTotal(order), total, lines: chargedLines }, !abroad, { enabled: showGst && !taxOff, rate: gstRate, type: options.gstType ?? gstDefaults.type });

  const lines = buildInvoiceLines({
    adultCount: order.adultCount,
    totalParticipants: order.totalParticipants,
    individualPricingEnabled: order.individualPricingEnabled,
    childrenCharge: Number(order.childrenCharge),
    transportationCost: Number(order.transportationCost),
    otherCharges: Number(order.otherCharges),
    customCharges: parseCustomCharges(order.customCharges),
    discount: Number(order.discount),
    total: netTotal(order),
    mealPlanEntries: order.mealPlanEntries.map((e) => ({
      date: e.date,
      mealType: e.mealType,
      price: e.price === null ? null : Number(e.price),
      menuName: e.menu?.name ?? null,
      menuPricePerPlate: e.menu ? Number(e.menu.pricePerPlate) : null,
      items: e.items.map((i) => ({ name: i.name, itemType: i.itemType, unitPrice: Number(i.unitPrice), quantity: i.quantity, isExtra: i.isExtra, addOnType: i.addOn?.type ?? null })),
    })),
  });

  const number = await nextInvoiceNumber(organizationId, "INVOICE", db);
  const addressParts = [organization.addressLine1, organization.addressLine2, organization.city, organization.state, organization.postalCode].filter(Boolean);
  const invoice = await db.invoice.create({
    data: {
      organizationId,
      orderId,
      type: "INVOICE",
      number,
      status: "DRAFT",
      dueDate: options.dueDate === undefined ? order.eventStartDate : options.dueDate,
      customerName: order.customer.name,
      customerPhone: order.customer.phone,
      customerEmail: order.customer.email,
      customerAddress: order.eventAddress,
      businessName: organization.name,
      businessAddress: addressParts.join(", ") || null,
      businessGstNumber: organization.gstNumber,
      ...businessTax,
      ...tax,
      terms: terms?.trim() ? terms : null,
      currency: currencyOf(organization.currency),
      items: {
        create: lines.map((line, index) => ({
          description: line.description,
          detail: line.detail ?? null,
          hsnSac: tax.gstEnabled ? DEFAULT_SAC : null,
          quantity: line.quantity,
          rate: line.rate,
          amount: round2(line.quantity * line.rate),
          sortOrder: index,
        })),
      },
    },
    include: { items: true },
  });
  await syncInvoiceStatuses(orderId, db);
  await audit({ organizationId, actorUserId: options.actorUserId, action: "invoice.create", recordType: "Invoice", recordId: invoice.id, after: { number, orderId, total } }, db);
  if (taxChanged) await auditTaxChange(organizationId, options.actorUserId, invoice.id, found, order, db);
  return invoice;
}

const auditTaxChange = (organizationId: string, actorUserId: string | undefined, invoiceId: string, before: Order, after: Order, db: Prisma.TransactionClient) => {
  const row = (order: Order) => ({ orderId: order.id, taxOff: order.taxOff, tax: orderTaxOf(order), total: Number(order.total) });
  return audit({ organizationId, actorUserId, action: "invoice.tax_changed", recordType: "Invoice", recordId: invoiceId, before: row(before), after: row(after) }, db);
};

/** "Charge tax" on an invoice that has not been sent (W6): the order and the invoice change together. Back on, the order's own rates apply. */
export async function setInvoiceTax(organizationId: string, invoiceId: string, chargeTax: boolean, actorUserId: string): Promise<{ orderId: string }> {
  return prisma.$transaction(async (db) => {
    const where = { id: invoiceId, organizationId, type: "INVOICE" as const };
    const { orderId } = await db.invoice.findFirstOrThrow({ where, select: { orderId: true } });
    await db.$queryRaw`SELECT "id" FROM "order" WHERE "id" = ${orderId} AND "organizationId" = ${organizationId} FOR UPDATE`;
    const [invoice, before, organization, gst] = await Promise.all([
      db.invoice.findFirstOrThrow({ where }),
      db.order.findFirstOrThrow({ where: { id: orderId, organizationId } }),
      db.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { countryCode: true, gstShowOnInvoices: true } }),
      getGstSettings(organizationId),
    ]);
    if (invoice.sentAt || invoice.status === "CANCELLED") throw new InvoiceError("Cancel this invoice and make a new one to change its tax.", { key: "invoices.errors.taxSent" });
    const stored = linesOf(before.taxLines);
    const after = await changeOrderTax(db, before, !chargeTax, chargeTax && stored.length === 0 ? await defaultOrderTax(organizationId) : stored);
    const columns = invoiceTaxColumns(
      { extra: invoice.taxExtra, net: Number(invoice.taxableValue), total: Number(invoice.total), lines: orderTaxOf(after) },
      organization.countryCode === "IN",
      { enabled: organization.gstShowOnInvoices === true && chargeTax, rate: Number(invoice.gstRate) || gst.rate, type: invoice.gstType },
    );
    await db.invoice.update({ where: { id: invoiceId }, data: columns });
    await db.invoiceItem.updateMany({ where: { invoiceId }, data: { hsnSac: columns.gstEnabled ? DEFAULT_SAC : null } });
    await syncInvoiceStatuses(orderId, db);
    await auditTaxChange(organizationId, actorUserId, invoiceId, before, after, db);
    return { orderId };
  });
}

/** What "Charge tax" on Create Invoice and on a draft shows. `lines` and `gst` are what it charges when it is on. */
export interface InvoiceTaxChoice {
  india: boolean;
  /** False on an order from before W6: its GST is inside the total, so the total stays. */
  extra: boolean;
  on: boolean;
  /** The order's total without tax, and as it is now. */
  net: number;
  total: number;
  lines: TaxLine[];
  gst: { type: GstType; rate: number } | null;
}

/** `null` when there is no tax to switch: the kitchen charges none and the order has none. */
export async function orderInvoiceTaxChoice(organizationId: string, order: Pick<Order, "taxExtra" | "taxOff" | "taxLines" | "total" | "taxTotal">): Promise<InvoiceTaxChoice | null> {
  const [abroad, gst, defaults] = await Promise.all([getTaxSettings(organizationId), getGstSettings(organizationId), defaultOrderTax(organizationId)]);
  const india = abroad === null;
  const base = { india, extra: order.taxExtra, net: netTotal(order), total: Number(order.total) };
  if (!order.taxExtra) return india && gst.showOnInvoices ? { ...base, on: !order.taxOff, lines: [], gst: { type: gst.type, rate: gst.rate } } : null;
  const stored = linesOf(order.taxLines);
  const lines = stored.length > 0 ? stored : defaults;
  return lines.length > 0 ? { ...base, on: !order.taxOff && stored.length > 0, lines, gst: india ? gstOf(lines) : null } : null;
}

/** The same for an invoice; `null` once it is sent or cancelled, and for a receipt. */
export async function invoiceTaxChoice(organizationId: string, invoiceId: string): Promise<InvoiceTaxChoice | null> {
  const invoice = await prisma.invoice.findFirst({ where: { id: invoiceId, organizationId, type: "INVOICE", sentAt: null, status: { not: "CANCELLED" } }, select: { order: true } });
  return invoice && orderInvoiceTaxChoice(organizationId, invoice.order);
}

export async function confirmedPaidForOrder(orderId: string, db: Db = prisma): Promise<number> {
  const result = await db.payment.aggregate({ where: { orderId, status: "CONFIRMED" }, _sum: { amount: true } });
  return Number(result._sum.amount ?? 0);
}

/** Re-derives every INVOICE's status for an order from its confirmed payments. */
export async function syncInvoiceStatuses(orderId: string, db: Db = prisma) {
  const [invoices, paid] = await Promise.all([db.invoice.findMany({ where: { orderId, type: "INVOICE" } }), confirmedPaidForOrder(orderId, db)]);
  for (const invoice of invoices) {
    const status = computeInvoiceStatus({ total: Number(invoice.total), paid, sentAt: invoice.sentAt, cancelled: invoice.status === "CANCELLED" });
    if (status !== invoice.status) await db.invoice.update({ where: { id: invoice.id }, data: { status } });
  }
}

/** What the invoice document needs from its order: event details, guests, and the menu with each dish's category. */
const DOCUMENT_ORDER_SELECT = {
  id: true,
  status: true,
  orderNumber: true,
  total: true,
  discount: true,
  eventStartDate: true,
  eventEndDate: true,
  venue: true,
  totalParticipants: true,
  adultCount: true,
  childBelow5Count: true,
  child5To10Count: true,
  eventType: { select: { name: true } },
  mealPlanEntries: {
    orderBy: [{ date: "asc" as const }, { mealType: "asc" as const }],
    select: {
      menu: { select: { name: true } },
      items: { select: { name: true, itemType: true, isExtra: true, menuItem: { select: { categories: { select: { category: { select: { name: true } } }, take: 1 } } } } },
    },
  },
} satisfies Prisma.OrderSelect;

export async function getInvoice(organizationId: string, id: string) {
  return prisma.invoice.findFirst({
    where: { id, organizationId },
    include: { items: { orderBy: { sortOrder: "asc" } }, order: { select: DOCUMENT_ORDER_SELECT } },
  });
}

/** The invoice for a hand-off could not be created for a reason other than "nothing to invoice", so the hand-off as a whole is rolled back. */
export class KitchenHandoffInvoiceError extends Error {
  constructor(readonly original: unknown) {
    super(original instanceof Error ? original.message : "Unknown error");
  }
}

/**
 * Called when an order is sent to the kitchen (AJ, 2026-10-10): creates its invoice as a Draft with the kitchen's saved GST
 * defaults, so nobody has to click Create Invoice for every order. It does nothing when the switch is off, the order already
 * has an invoice, or there is no amount yet.
 *
 * Inside the hand-off's transaction (`db` given) the invoice is part of the same all-or-nothing change: an unexpected failure
 * throws `KitchenHandoffInvoiceError`, the transaction rolls back (no hand-off without its invoice, no half-written state) and the
 * caller reports it and writes `invoice.auto_create_failed` to the audit log. Called on its own (no `db`), it keeps its old
 * behaviour: it never throws, a failure is only audited.
 */
export async function createInvoiceOnKitchenHandoff(organizationId: string, orderId: string, actorUserId?: string, db?: Prisma.TransactionClient, afterCommit?: AfterCommit) {
  try {
    if (!(await getAutoInvoice(organizationId))) return null;
    const reader = db ?? prisma;
    const order = await reader.order.findFirst({ where: { id: orderId, organizationId }, select: { total: true, status: true } });
    if (!order || order.status === "CANCELLED" || Number(order.total) <= 0) return null;
    // The real once-only check is inside generateInvoiceFromOrder, under the order lock; this early look just avoids needless work.
    const existing = await reader.invoice.findFirst({ where: { organizationId, orderId, type: "INVOICE", status: { not: "CANCELLED" } }, select: { id: true } });
    if (existing) return null;
    try {
      const invoice = await generateInvoiceFromOrder(organizationId, orderId, { actorUserId }, db);
      // The customer is emailed the invoice once the hand-off has committed (a failed email never undoes the hand-off).
      if (afterCommit) afterCommit.push(() => sendInvoiceAutomatically(organizationId, invoice.id, actorUserId));
      return invoice;
    } catch (error) {
      // "Already has an invoice" / "no amount" are outcomes, not failures: nothing to create.
      if (error instanceof InvoiceError) return null;
      throw error;
    }
  } catch (error) {
    if (db) throw new KitchenHandoffInvoiceError(error);
    await audit({
      organizationId,
      actorUserId,
      action: "invoice.auto_create_failed",
      recordType: "Order",
      recordId: orderId,
      after: { error: error instanceof Error ? error.message : "Unknown error" },
    }).catch(() => undefined);
    return null;
  }
}

export async function cancelInvoice(organizationId: string, id: string, actorUserId: string) {
  const invoice = await prisma.invoice.findFirstOrThrow({ where: { id, organizationId, type: "INVOICE" } });
  if (invoice.status === "PAID" || invoice.status === "PARTIALLY_PAID") throw new InvoiceError("An invoice with payments on it cannot be cancelled.", { key: "invoices.errors.hasPayments" });
  await prisma.invoice.update({ where: { id }, data: { status: "CANCELLED" } });
  await audit({ organizationId, actorUserId, action: "invoice.cancel", recordType: "Invoice", recordId: id, before: { status: invoice.status } });
}

export async function listInvoices(organizationId: string, filter: { type?: "INVOICE" | "RECEIPT"; search?: string; locationId?: string | null } = {}) {
  const invoices = await prisma.invoice.findMany({
    where: { organizationId, ...(filter.type ? { type: filter.type } : {}), ...(filter.locationId ? { order: { events: { some: { assignedKitchenId: filter.locationId } } } } : {}) },
    orderBy: { createdAt: "desc" },
    include: { order: { select: { id: true, orderNumber: true, customer: { select: { name: true } }, venue: true } } },
  });
  const orderIds = [...new Set(invoices.map((i) => i.orderId))];
  const paid = await prisma.payment.groupBy({ by: ["orderId"], where: { orderId: { in: orderIds }, status: "CONFIRMED" }, _sum: { amount: true } });
  const paidByOrder = new Map(paid.map((p) => [p.orderId, Number(p._sum.amount ?? 0)]));
  return invoices.map((invoice) => ({ ...invoice, paid: paidByOrder.get(invoice.orderId) ?? 0 }));
}

/** An invoice by its secure link token's resource id, with what the customer's page needs. */
export async function getInvoiceForCustomer(organizationId: string, id: string) {
  const invoice = await prisma.invoice.findFirst({
    where: { id, organizationId },
    include: { items: { orderBy: { sortOrder: "asc" } }, order: { select: DOCUMENT_ORDER_SELECT } },
  });
  if (!invoice) return null;
  const paid = invoice.type === "INVOICE" ? await confirmedPaidForOrder(invoice.orderId) : Number(invoice.total);
  return { invoice, paid };
}
