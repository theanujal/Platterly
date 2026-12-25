import "server-only";
import type { GuestNeed } from "@platterly/contract/allergens";
import { audit } from "@/lib/audit/audit";
import { prisma } from "@/lib/db";
import { ValidationError } from "@/lib/errors";
import { addOnAllergens, dishAllergens } from "./dish-allergens";
import { dishMarks, needSummaries, parseGuestNeeds, type DishMark, type NeedSummary } from "./need-state";
import { allergensOn } from "./settings";

type Guests = { totalParticipants?: number | null; adultCount?: number | null; childBelow5Count?: number | null; child5To10Count?: number | null };

/** The event's guests, or null while nobody typed them. */
const guestsOf = (o: Guests): number | null => o.totalParticipants || (o.adultCount ?? 0) + (o.childBelow5Count ?? 0) + (o.child5To10Count ?? 0) || null;

/** The stored column as a list. Throws on an unreadable one: a kitchen must not cook on a list with an allergy missing. */
export const storedGuestNeeds = (value: unknown): GuestNeed[] => (value === null ? [] : parseGuestNeeds(value, null));

/** The column of a new order, or of a quotation. Nothing is written when the form sent none or the kitchen does not work with allergens. */
export async function guestNeedsColumn(organizationId: string, needs: unknown, guests: Guests): Promise<{ guestNeeds?: GuestNeed[] }> {
  if (needs === undefined || !(await allergensOn(organizationId))) return {};
  return { guestNeeds: parseGuestNeeds(needs, guestsOf(guests)) };
}

/**
 * An order's needs against everything it serves, for the kitchen: the summary, and the marks by order line. Null = nothing to show (no
 * needs, or the kitchen does not work with allergens). A line with no dish behind it counts as not confirmed; a Setup Style is not food.
 */
export async function orderNeeds(organizationId: string, order: { id: string; guestNeeds: unknown }): Promise<{ summaries: NeedSummary[]; marks: Map<string, DishMark[]> } | null> {
  const needs = storedGuestNeeds(order.guestNeeds);
  if (needs.length === 0 || !(await allergensOn(organizationId))) return null;
  const lines = (await prisma.orderItem.findMany({ where: { orderId: order.id }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, menuItemId: true, addOnId: true, addOn: { select: { type: true } } } })).filter((l) => l.addOn?.type !== "SETUP_STYLE");
  const ids = (key: "menuItemId" | "addOnId") => lines.flatMap((l) => l[key] ?? []);
  const [dishes, addOns] = await Promise.all([dishAllergens(organizationId, ids("menuItemId")), addOnAllergens(organizationId, ids("addOnId"))]);
  const served = lines.map((line) => {
    const state = dishes.get(line.menuItemId ?? "") ?? addOns.get(line.addOnId ?? "");
    return { id: line.id, name: line.name, state: state ? { ...state.facts, allergens: state.current, labels: state.labels, confirmed: state.confirmed } : null };
  });
  return { summaries: needSummaries(needs, served), marks: new Map(served.map((dish) => [dish.id, dishMarks(needs, dish)])) };
}

/** Saves the needs of an existing order, also a locked one: late allergy news still has to reach the kitchen. A closed order is history. */
export async function setGuestNeeds(organizationId: string, orderId: string, needs: unknown, actorUserId: string): Promise<void> {
  if (!(await allergensOn(organizationId))) return;
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "order" WHERE "id" = ${orderId} AND "organizationId" = ${organizationId} FOR UPDATE`;
    const order = await tx.order.findFirstOrThrow({ where: { id: orderId, organizationId } });
    if (order.status === "COMPLETED" || order.status === "CANCELLED") throw new ValidationError("This order is closed, so its guests' needs can't change.", { key: "allergens.needs.errors.closed" });
    const before = storedGuestNeeds(order.guestNeeds);
    const after = parseGuestNeeds(needs, guestsOf(order));
    // Both sides come out of parseGuestNeeds, so the keys are in the same order.
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    await tx.order.update({ where: { id: orderId }, data: { guestNeeds: after, guestNeedsUpdatedAt: new Date() } });
    await audit({ organizationId, actorUserId, action: "order.guest_needs", recordType: "Order", recordId: orderId, before: { guestNeeds: before }, after: { guestNeeds: after } }, tx);
  });
}
