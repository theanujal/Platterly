/**
 * The catalogs the menu-approval queue's client components read, on top of the shared client ones (`AreaIntl` in `menu-approvals/layout.tsx`).
 * Only the filter bar is a client component (`menuApprovals.filter`; `menuApprovalStatus` is already shared); the review renders on the order page.
 */
export const MENU_APPROVALS_NAMESPACES = ["menuApprovals"] as const;
