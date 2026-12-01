import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { hasPermission, requireActiveOrganization, requirePermission, sensitiveAccess } from "@/lib/auth/require-session";
import { assertOrderAtMyLocation, getActiveLocation } from "@/modules/locations/active-location";
import { getOrderMenuApproval } from "@/modules/menu-approvals/approval-link";
import { orderPageMode } from "@/modules/menu-approvals/page-access";
import { getOrder } from "@/modules/orders/order";
import { orderDetailForApp } from "@/modules/mobile-api/serialize";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** One order, read-only, with the web order page's checks in the same order: page mode (403), location (404), the order itself (404). */
export const GET = mobileRoute(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  const [editOrders, approveMenus, viewOrders] = await Promise.all([
    hasPermission({ orders: ["edit"] }, organizationId),
    hasPermission({ menus: ["approve"] }, organizationId),
    hasPermission({ orders: ["view"] }, organizationId),
  ]);
  const mode = orderPageMode({ editOrders, approveMenus, viewOrders });
  if (mode === "none") await requirePermission({ orders: ["edit"] }, organizationId);
  await assertOrderAtMyLocation(organizationId, session.user.id, id);
  const [order, approval, prices, active] = await Promise.all([
    getOrder(organizationId, id),
    getOrderMenuApproval(organizationId, id),
    sensitiveAccess(organizationId),
    getActiveLocation(organizationId, session.user.id),
  ]);
  if (!order) notFound();
  // The order's live invoice, as the web order page finds it, only for someone who may open invoice PDFs.
  const invoice =
    prices.commercialDocuments && (await hasPermission({ invoices: ["view"] }, organizationId))
      ? await prisma.invoice.findFirst({ where: { organizationId, orderId: id, type: "INVOICE", status: { not: "CANCELLED" } }, select: { id: true, number: true } })
      : undefined;
  const body = { ...orderDetailForApp(order, approval, { ...prices, contacts: mode === "edit", showLocation: active.enabled }), ...(invoice ? { invoice } : {}) };
  return Response.json(body, { headers: { "cache-control": "no-store" } });
});
