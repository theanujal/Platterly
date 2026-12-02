import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import en from "../en.json";
import { ORDER_STATUS_LABEL, MENU_SELECTION_STATUS_LABEL } from "@/modules/orders/order-status";
import { KITCHEN_PRODUCTION_STATUS_LABEL } from "@/modules/menu-approvals/kitchen-production-status";

// The web components that show an order, kitchen or menu status (languages plan L1, Task 4).
const APP = "src/app/(app)";
const COMPONENTS = [
  `${APP}/calendar/_components/day-list.tsx`,
  `${APP}/customers/[id]/page.tsx`,
  `${APP}/kitchen-dashboard/[id]/page.tsx`,
  `${APP}/menu-approvals/page.tsx`,
  `${APP}/orders/[id]/_components/approval-only-order-view.tsx`,
  `${APP}/orders/[id]/_components/order-summary-card.tsx`,
  `${APP}/orders/[id]/page.tsx`,
  `${APP}/orders/_components/order-card.tsx`,
  `${APP}/orders/_components/order-list-row.tsx`,
  `${APP}/orders/page.tsx`,
  `${APP}/dashboard/_components/todays-orders-card.tsx`,
  `${APP}/kitchen-dashboard/_components/stage-actions.tsx`,
  `${APP}/kitchen-dashboard/_components/stage-select.tsx`,
  `${APP}/orders/[id]/_components/order-approval-panel.tsx`,
  `${APP}/orders/[id]/_components/order-status-card.tsx`,
  `${APP}/orders/_components/orders-filter-bar.tsx`,
  `${APP}/orders/_components/status-panel.tsx`,
  `${APP}/staff/_components/logistics-card.tsx`,
  "src/components/app-shell/global-search.tsx",
  "src/modules/menu-approvals/_components/review/approval-status-card.tsx",
];

describe("web status labels", () => {
  it("the catalog's English matches the maps emails, PDFs and notifications keep using", () => {
    expect(en.orderStatus).toEqual(ORDER_STATUS_LABEL);
    expect(en.kitchenStage).toEqual(KITCHEN_PRODUCTION_STATUS_LABEL);
    expect(en.menuApprovalStatus).toEqual(MENU_SELECTION_STATUS_LABEL);
  });

  it("no web component looks a status up in an English map any more", () => {
    // STATUS_LABEL[ is the same order map under its local names (order-display.ts, the menu-approvals page, global search); QUOTE_STATUS_LABEL is L2.
    const lookup = /\b(ORDER_STATUS_LABEL|KITCHEN_PRODUCTION_STATUS_LABEL|MENU_SELECTION_STATUS_LABEL|STATUS_LABEL)\[/;
    const left = COMPONENTS.filter((file) => lookup.test(readFileSync(path.resolve(file), "utf8")));
    expect(left).toEqual([]);
  });
});
