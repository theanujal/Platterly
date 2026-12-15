import type { Translate } from "@/lib/errors";

export type DeleteRefusal = { name: string; orders: number; quotations: number; events: number };

/**
 * "Meera has 2 orders, 1 quotation, so they can't be deleted. …" in the person's language: only the non-zero counts, joined
 * with ", " as the English always was. Counts go in twice: as a number for the plural, as text (`n`) so 1000 stays "1000".
 */
export function deleteRefusalText(t: Translate, { name, ...counts }: DeleteRefusal): string {
  const parts = (["orders", "quotations", "events"] as const)
    .filter((kind) => counts[kind] > 0)
    .map((kind) => t(`customers.errors.count.${kind}`, { count: counts[kind], n: String(counts[kind]) }));
  return t("customers.errors.cannotDelete", { name, parts: parts.join(", ") });
}
