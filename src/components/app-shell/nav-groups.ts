import type { statement } from "@/lib/auth/permissions";

type Needs = { [R in keyof typeof statement]?: (typeof statement)[R][number][] };

/**
 * Sidebar entries that hold several pages as tabs (AJ, 2026-10-04). Each page keeps its own address, so links, exports
 * and bookmarks keep working; the group only decides the menu name and which tabs a role sees. A tab is shown to a
 * role only when it could open that page, and the menu entry opens the first tab the role is allowed.
 * On screen the names come from `shell.nav.groups.<id>` and `shell.nav.tabs.<key>`; `label` keeps the English for anything else.
 */
export const NAV_GROUPS = {
  reports: {
    label: "Reports & Activity",
    tabs: [
      { key: "reports", label: "Reports", href: "/reports", needs: { reports: ["view"] } as Needs },
      { key: "activity", label: "Activity", href: "/audit-log", needs: { audit: ["view"] } as Needs },
    ],
  },
  finance: {
    label: "Finance",
    tabs: [
      { key: "expenses", label: "Expenses", href: "/expenses", needs: { expenses: ["view"] } as Needs },
      { key: "profitability", label: "Profitability", href: "/profitability", needs: { expenses: ["view"] } as Needs },
      { key: "overduePayments", label: "Overdue Payments", href: "/overdue-payments", needs: { payments: ["view"] } as Needs },
    ],
  },
  stock: {
    label: "Stock & Supplies",
    tabs: [
      { key: "inventory", label: "Inventory", href: "/inventory", needs: { inventory: ["view"] } as Needs },
      { key: "suppliers", label: "Suppliers", href: "/suppliers", needs: { inventory: ["view"] } as Needs },
      { key: "purchasing", label: "Purchasing", href: "/purchasing", needs: { inventory: ["view"] } as Needs },
    ],
  },
} as const;

export type NavGroupId = keyof typeof NAV_GROUPS;
