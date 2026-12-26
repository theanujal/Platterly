import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarDays, ClipboardList, ConciergeBell, MapPin, Users } from "lucide-react";
import { assertKitchenAtMyLocation } from "@/modules/locations/active-location";
import { requireActiveOrganization, requirePermission, hasPermission } from "@/lib/auth/require-session";
import { getKitchenPrepSheet } from "@/modules/menu-approvals/menu-approval";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { instant } from "@/lib/time/timezone";
import { ClashSummary } from "@/components/allergens/clash-summary";
import { Badge } from "@/components/ui/badge";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { PrepSheetActions } from "../_components/prep-sheet-actions";
import { PrepMeals } from "../_components/prep-meals";
import { StageActions } from "../_components/stage-actions";
import type { KitchenProductionStatus } from "@/generated/prisma/enums";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("kitchenDashboard.meta");
  return { title: t("prep"), robots: { index: false, follow: false } };
}

const STAGE_BADGE: Record<KitchenProductionStatus, "neutral" | "info" | "success" | "danger"> = {
  PENDING: "neutral",
  IN_PREPARATION: "info",
  READY: "info",
  DELIVERED: "success",
  CANCELLED: "danger",
};

const formatDate = (date: Date, locale: Locale, options: Intl.DateTimeFormatOptions) => date.toLocaleDateString(intlLocale(locale), { timeZone: "UTC", ...options });

// Read-only "what do we cook" sheet for the kitchen (AJ, 2026-09-30, from his
// screenshot). The kitchen role has no menus:approve, so linking to
// /menu-approvals/[id] sent it to a closed page — this route needs only
// kitchen:view (the PDF needs kitchen:viewPdf, moving the stage kitchen:updateStatus; both checked again by the route and the action).
export default async function KitchenPrepSheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ kitchen: ["view"] }, organizationId);
  const [tKitchen, t, locale] = await Promise.all([getTranslations("kitchenStage"), getTranslations("kitchenDashboard"), getLocale() as Promise<Locale>]);
  const [canPdf, canUpdateStage] = await Promise.all([hasPermission({ kitchen: ["viewPdf"] }, organizationId), hasPermission({ kitchen: ["updateStatus"] }, organizationId)]);

  const sheet = await getKitchenPrepSheet(organizationId, id);
  if (!sheet) notFound();
  await assertKitchenAtMyLocation(organizationId, session.user.id, sheet.selection.event.assignedKitchenId);
  const { selection, meals, guests, extraPercent, isMultiOrder, kitchenNotes, kitchenNotesUpdatedAt } = sheet;
  const { event } = selection;

  const menuNames = [...new Set(meals.map((m) => m.menuName).filter((n): n is string => Boolean(n)))];
  const notes = [kitchenNotes, event.notes].filter((n): n is string => Boolean(n?.trim()));

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb
        items={[{ label: t("board.breadcrumbDashboard"), href: "/dashboard" }, { label: t("board.title"), href: "/kitchen-dashboard" }, { label: event.customer.name }]}
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold">{event.customer.name}</h1>
            <Badge variant={STAGE_BADGE[selection.kitchenProductionStatus]}>{tKitchen(selection.kitchenProductionStatus)}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {[event.order?.orderNumber, event.eventType.name].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {canPdf && <PrepSheetActions pdfUrl={`/kitchen-dashboard/${selection.id}/pdf`} />}
          {canUpdateStage && <StageActions menuSelectionId={selection.id} currentStage={selection.kitchenProductionStatus} />}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <span className="flex items-center gap-2">
          <CalendarDays className="size-4 text-muted-foreground" />
          {formatDate(event.startDate, locale, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
        </span>
        <span className="flex items-center gap-2">
          <Users className="size-4 text-muted-foreground" />
          {t("board.guests", { count: guests })}
        </span>
        {menuNames.length > 0 && (
          <span className="flex items-center gap-2">
            <ConciergeBell className="size-4 text-muted-foreground" />
            {menuNames.join(", ")}
          </span>
        )}
        <span className="flex items-center gap-2">
          <MapPin className="size-4 text-muted-foreground" />
          {event.assignedKitchen?.name ?? t("prep.notAssigned")}
        </span>
      </div>

      {sheet.needs && (
        <ClashSummary
          summaries={sheet.needs.summaries}
          changed={sheet.needs.updatedAt && instant(sheet.needs.updatedAt, await getTenantTimeZone(organizationId), intlLocale(locale), { day: "numeric", month: "short", year: "numeric" })}
        />
      )}

      {meals.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">{t("prep.noDishesPlanned")}</p>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <PrepMeals
            guests={guests}
            extraPercent={extraPercent}
            isMultiOrder={isMultiOrder}
            meals={meals.map((meal) => ({
              key: `${meal.date.toISOString()}|${meal.mealType}`,
              mealType: meal.mealType,
              dateLabel: formatDate(meal.date, locale, { weekday: "short", day: "numeric", month: "short" }),
              menuName: meal.menuName,
              categories: meal.categories,
            }))}
          />
          <aside className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4" aria-label={t("prep.notesAria")}>
            <div className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <ClipboardList className="size-4.5" />
              </span>
              <div className="min-w-0">
                <h2 className="font-semibold">{t("prep.notesTitle")}</h2>
                {kitchenNotesUpdatedAt && notes.length > 0 && (
                  <p className="text-xs text-muted-foreground" data-testid="prep-notes-updated">
                    {t("prep.updated", { when: instant(kitchenNotesUpdatedAt, await getTenantTimeZone(organizationId), intlLocale(locale), { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) })}
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-col gap-2 rounded-lg bg-muted/50 p-3 text-sm whitespace-pre-line">
              {notes.length > 0 ? (
                notes.map((note, i) => <p key={i}>{note}</p>)
              ) : (
                <p className="text-muted-foreground">{t("prep.noNotes")}</p>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
