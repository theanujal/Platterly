import { VISIT_SOURCE_LABEL } from "@/modules/storefront-visits/visit-math";
import type { VisitSource } from "@/generated/prisma/enums";

/** next-intl's `t` (server or `createTranslator`), from the root, so one function reaches `customers.*` and `visitSource.*`. */
type Translate = (key: string, params?: Record<string, string | number>) => string;

export type ActivityEntry =
  | { kind: "customer" | "quotation" | "draft" }
  | { kind: "order"; orderNumber: string | null }
  | { kind: "note"; author: string };

/** The activity timeline's line for one entry (author names and order numbers stay as typed). */
export function activityTitle(t: Translate, entry: ActivityEntry): string {
  switch (entry.kind) {
    case "customer":
      return t("customers.activity.customerAdded");
    case "order":
      return t("customers.activity.orderCreated", { number: entry.orderNumber || "none" });
    case "quotation":
      return t("customers.activity.quotationCreated");
    case "note":
      return t("customers.activity.noteAdded", { author: entry.author });
    case "draft":
      return t("customers.activity.draftStarted");
  }
}

/** Where a storefront lead came from; the tag (`sourceDetail`) is added only when it says more than the English source name. */
export function arrivalLabel(t: Translate, source: VisitSource, detail: string | null): string {
  const label = t(`visitSource.${source}`);
  return detail && detail !== VISIT_SOURCE_LABEL[source].toLowerCase() ? t("customers.profile.arrivalWithDetail", { source: label, detail }) : label;
}
