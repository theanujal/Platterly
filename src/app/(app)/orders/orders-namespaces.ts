import { PAYMENTS_NAMESPACES } from "../invoices/invoices-namespaces";

/** The catalogs the orders pages' client components read, on top of the shared client ones (`AreaIntl` in `orders/layout.tsx`). */
export const ORDERS_NAMESPACES = ["orders", "orderKind", "statusHistory", "venueType", "vehicleAccess", "mealType", "paymentStatus", "stageControl", "menuApprovalReview", "menuPlanner", ...PAYMENTS_NAMESPACES] as const;
