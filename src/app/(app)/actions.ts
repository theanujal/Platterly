"use server";

import { revalidatePath } from "next/cache";
import { markAllRead, markRead } from "@/modules/notifications/inbox";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { requireActiveOrganization, hasPermission, canSee, requireSession } from "@/lib/auth/require-session";
import { allowedLocales, isLocale } from "@platterly/messages";
import { ACTIVE_LOCATION_COOKIE, getActiveLocation } from "@/modules/locations/active-location";
import { prisma } from "@/lib/db";
import { listOrders } from "@/modules/orders/order";
import type { OrderStatus } from "@/generated/prisma/enums";

export interface GlobalSearchResult {
  id: string;
  orderNumber: string | null;
  status: OrderStatus;
  /** Null for a viewer without the order-prices right: the server does not send the amount. */
  total: number | null;
  customerName: string;
  customerPhone: string;
}

// Backs the app shell's header search bar (client, order number, phone) —
// deliberately scoped to Order, not Customer, since this is a
// "find the order I'm looking for" search, not a CRM lookup.
export async function searchOrdersAction(query: string): Promise<GlobalSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const { session, organizationId } = await requireActiveOrganization();
  // Empty, not refused: a 403 inside a server action replaces whatever page the person is on (#176).
  if (!(await hasPermission({ orders: ["view"] }, organizationId))) return [];

  // Same location as the Orders page: a member held to one location must not see other locations' orders here (#153).
  const { locationId } = await getActiveLocation(organizationId, session.user.id);
  const orders = await listOrders(organizationId, { search: trimmed, take: 8, locationId });
  const showTotal = await canSee("orderPrices", organizationId);

  return orders.map((order) => ({
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    total: showTotal ? Number(order.total) : null,
    customerName: order.customer.name,
    customerPhone: order.customer.phone,
  }));
}

// The header bell. Only ever touches the signed-in person's own notifications (see modules/notifications/inbox.ts).
export async function markNotificationReadAction(id: string): Promise<void> {
  const { session, organizationId } = await requireActiveOrganization();
  await markRead(organizationId, session.user.id, id);
  revalidatePath("/", "layout");
}

export async function markAllNotificationsReadAction(): Promise<void> {
  const { session, organizationId } = await requireActiveOrganization();
  await markAllRead(organizationId, session.user.id);
  revalidatePath("/", "layout");
}

/**
 * Chunk 23 — the header's location switcher. Owner only, and only while multiple locations are on; a location from
 * another kitchen is refused. Null means "all locations".
 */
export async function setActiveLocationAction(locationId: string | null): Promise<void> {
  const { session, organizationId } = await requireActiveOrganization();
  const active = await getActiveLocation(organizationId, session.user.id);
  if (!active.canSwitch) return;
  const cookieStore = await cookies();
  if (locationId === null) {
    cookieStore.delete(ACTIVE_LOCATION_COOKIE);
  } else {
    const location = await prisma.kitchen.findFirst({ where: { id: locationId, organizationId }, select: { id: true } });
    if (!location) return;
    cookieStore.set(ACTIVE_LOCATION_COOKIE, location.id, { path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365 });
  }
  revalidatePath("/", "layout");
}

/**
 * The language menu (languages plan, Part B): saves the person's interface language on their own account (it follows them to the app and
 * other devices) and in the NEXT_LOCALE cookie, so this browser keeps it after sign-out. Only a language the site offers is accepted.
 */
export async function setLocaleAction(locale: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isLocale(locale) || !allowedLocales(process.env.NODE_ENV === "production").includes(locale)) return { ok: false, error: (await getTranslations("shell.language"))("unavailable") };
  const session = await requireSession();
  await prisma.user.update({ where: { id: session.user.id }, data: { locale } });
  (await cookies()).set("NEXT_LOCALE", locale, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  return { ok: true };
}
