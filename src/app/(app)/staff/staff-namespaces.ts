/**
 * The Staffing and Logistics cards (`EventOps`) sit on the order's Staffing tab too, so their words ride with
 * `ORDERS_NAMESPACES` as well (Sharath, 2026-12-22, decision 1).
 */
export const STAFFING_NAMESPACES = ["staffing", "staffDuty", "dispatchStatus", "setupStatus"] as const;

/** The catalogs the staff pages' client components read, on top of the shared client ones (`AreaIntl` in `staff/layout.tsx`). `mealType` is for the booking hint. */
export const STAFF_NAMESPACES = ["staff", "staffingStatus", "mealType", ...STAFFING_NAMESPACES] as const;
