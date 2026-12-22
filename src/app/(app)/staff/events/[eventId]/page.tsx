import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";
import { assertKitchenAtMyLocation } from "@/modules/locations/active-location";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { prisma } from "@/lib/db";
import { Separator } from "@/components/ui/separator";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { EventOps } from "../../_components/event-ops";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("staff.meta");
  return { title: t("event"), robots: { index: false, follow: false } };
}

/** Where the kitchen team staffs one event. They cannot open the order itself, so this stands on its own. */
export default async function EventStaffingPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ staffing: ["view"] }, organizationId);
  const event = await prisma.event.findFirst({
    where: { id: eventId, organizationId },
    include: { order: { select: { id: true, orderNumber: true } }, customer: { select: { name: true } } },
  });
  if (!event) notFound();
  await assertKitchenAtMyLocation(organizationId, session.user.id, event.assignedKitchenId);

  const [t, locale] = await Promise.all([getTranslations(), getLocale() as Promise<Locale>]);
  const day = (d: Date) => d.toLocaleDateString(intlLocale(locale), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const when = event.startDate.getTime() === event.endDate.getTime() ? day(event.startDate) : t("staff.event.dateRange", { from: day(event.startDate), to: day(event.endDate) });

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb items={[{ label: t("shell.nav.dashboard"), href: "/dashboard" }, { label: t("shell.nav.staff"), href: "/staff" }, { label: event.order?.orderNumber ?? event.name }]} />
      <div>
        <h1 className="text-2xl font-semibold">
          {event.order?.orderNumber ? `${event.order.orderNumber} · ` : ""}
          {event.customer.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          {when}
          {event.guestCount ? ` · ${t("staff.event.guests", { count: String(event.guestCount) })}` : ""}
          {event.venue ? ` · ${event.venue}` : ""}
        </p>
      </div>
      <Separator />
      <EventOps organizationId={organizationId} eventId={event.id} orderId={event.order?.id ?? null} />
    </div>
  );
}
