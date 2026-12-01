/** Pure purchasing maths, shared by the pages and the server. */

export interface PoLine {
  quantity: number;
  receivedQuantity: number;
  unitCost: number;
}

const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export const orderedValue = (lines: PoLine[]) => money(lines.reduce((s, l) => s + l.quantity * l.unitCost, 0));
export const receivedValue = (lines: PoLine[]) => money(lines.reduce((s, l) => s + l.receivedQuantity * l.unitCost, 0));
export const remainingQuantity = (line: PoLine) => Math.max(0, Math.round((line.quantity - line.receivedQuantity) * 1000) / 1000);

/** Status after a receipt: everything in is RECEIVED, something in is PARTIALLY_RECEIVED. */
export function statusAfterReceipt(lines: PoLine[]): "RECEIVED" | "PARTIALLY_RECEIVED" | "ORDERED" {
  if (lines.every((l) => remainingQuantity(l) === 0)) return "RECEIVED";
  if (lines.some((l) => l.receivedQuantity > 0)) return "PARTIALLY_RECEIVED";
  return "ORDERED";
}

/** What we owe a supplier: the value of what has actually arrived, less what has been paid. Negative means paid ahead. */
export const outstandingBalance = (receivedTotal: number, paidTotal: number) => money(receivedTotal - paidTotal);

export const PO_STATUS_LABEL = {
  DRAFT: "Draft",
  ORDERED: "Ordered",
  PARTIALLY_RECEIVED: "Partly received",
  RECEIVED: "Received",
  CANCELLED: "Cancelled",
} as const;

export const PO_STATUS_TONE = {
  DRAFT: "neutral",
  ORDERED: "info",
  PARTIALLY_RECEIVED: "warning",
  RECEIVED: "success",
  CANCELLED: "danger",
} as const;

/** An order has a price once any line has a unit cost; orders raised without prices (the actual cost is captured on receiving) have none yet. */
export const isPriced = (lines: PoLine[]) => lines.some((l) => l.unitCost > 0);

/**
 * The value a purchase order list shows: the ordered value once priced; otherwise what has arrived at the prices paid on each receipt
 * (stock received before receipts were recorded keeps the line's own cost); otherwise null (not yet priced). Same rule as the web list.
 */
export function listValue(items: (PoLine & { receipts: { quantity: number; unitCost: number }[] })[]): { kind: "ordered" | "received"; amount: number } | null {
  if (isPriced(items)) return { kind: "ordered", amount: orderedValue(items) };
  const received = money(
    items.reduce((sum, i) => {
      const receiptQty = i.receipts.reduce((q, r) => q + r.quantity, 0);
      return sum + i.receipts.reduce((v, r) => v + r.quantity * r.unitCost, 0) + Math.max(0, i.receivedQuantity - receiptQty) * i.unitCost;
    }, 0),
  );
  return received > 0 ? { kind: "received", amount: received } : null;
}
