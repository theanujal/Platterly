import { PAYMENTS_NAMESPACES } from "../invoices/invoices-namespaces";
import { STAFFING_NAMESPACES } from "../staff/staff-namespaces";

/** The catalogs the orders pages' client components read, on top of the shared client ones (`AreaIntl` in `orders/layout.tsx`). */
export const ORDERS_NAMESPACES = ["orders", "orderKind", "statusHistory", "venueType", "vehicleAccess", "mealType", "paymentStatus", "stageControl", "menuApprovalReview", "menuPlanner", "allergens", ...PAYMENTS_NAMESPACES, ...STAFFING_NAMESPACES] as const;
