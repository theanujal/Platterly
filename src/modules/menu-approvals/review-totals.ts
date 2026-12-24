import { taxOn, type TaxLine } from "@platterly/contract/tax";
import { percentOf } from "@/modules/orders/amount";
import { resolveCustomCharges, sumCustomCharges, type CustomCharge } from "@/modules/orders/custom-charges";

/** What the order holds besides the meals; the same fields as `ReviewPricing`. Pure, so the review's live total and its test share it. */
export interface ReviewChargeInputs {
  childrenCharge: number;
  discount: number;
  discountMode: "FIXED" | "PERCENTAGE";
  discountRate: number;
  otherCharges: number;
  otherChargesMode: "FIXED" | "PERCENTAGE";
  otherChargesRate: number;
  transportationCost: number;
  transportationMode: "FIXED" | "PERCENTAGE";
  transportationRate: number;
  customChargeLines: CustomCharge[];
  /** Charged on top of everything else (W6). */
  tax?: TaxLine[];
}

/**
 * The one total formula (#161), used by `recalculateOrderTotals`, `recalculateQuotationTotals`, both forms' live totals and the
 * approval page: a percentage Discount, Extra / Service Cost, Transportation or team line is a share of the subtotal (meals + children),
 * so it moves with the meals.
 */
export function reviewTotals(mealsSubtotal: number, charges: ReviewChargeInputs) {
  const subtotal = mealsSubtotal + charges.childrenCharge;
  const resolve = (mode: "FIXED" | "PERCENTAGE", rate: number, fixed: number) => (mode === "PERCENTAGE" ? percentOf(subtotal, rate) : fixed);
  const discount = resolve(charges.discountMode, charges.discountRate, charges.discount);
  const otherCharges = resolve(charges.otherChargesMode, charges.otherChargesRate, charges.otherCharges);
  const transportationCost = resolve(charges.transportationMode, charges.transportationRate, charges.transportationCost);
  const customCharges = resolveCustomCharges(charges.customChargeLines, subtotal);
  const customSum = sumCustomCharges(customCharges);
  const chargesAndDiscount = transportationCost + otherCharges + customSum - discount;
  // Summed in the order the saved order always used, so stored totals stay the same to the last float bit.
  const net = subtotal - discount + transportationCost + otherCharges + customSum;
  const { lines: taxLines, tax: taxTotal, gross: total } = taxOn(net, charges.tax ?? []);
  return { subtotal, discount, otherCharges, transportationCost, customCharges, chargesAndDiscount, taxLines, taxTotal, total };
}
