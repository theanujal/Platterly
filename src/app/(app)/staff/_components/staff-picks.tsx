"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { X } from "lucide-react";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { MEAL_LABEL } from "@/modules/orders/event-slots";
import type { StaffDuty } from "@/generated/prisma/enums";
import type { Translate } from "@/lib/errors";
import { intlLocale } from "@/lib/format/locale";
import { assignStaffAction, removeAssignmentAction } from "../event-ops-actions";

/** What the server sends for the picker: the shapes of `listEventAssignments` and `listPickablePeople`, made plain for the client. */
export type PickedPerson = { id: string; name: string; duty: StaffDuty };
export type BookingView = { label: string; meals: { date: string; mealType: string }[] };
export type PickOption = { key: string; staffMemberId: string | null; memberId: string | null; name: string; defaultDuty: StaffDuty | null; bookings: BookingView[] };

/**
 * "DK-0004 · Sat 6 Dec Lunch" for each clashing order; meals are calendar days stored as UTC midnight. `tMeal` (the `mealType` catalog) and
 * `locale` word the meal and the date; without them it is today's English. The order label and the separators stay as they are.
 */
export function bookingText(bookings: BookingView[], tMeal?: Translate, locale: Locale = "en"): string {
  return bookings
    .map((b) => {
      const meals = b.meals.map((m) => `${new Date(`${m.date}T00:00:00Z`).toLocaleDateString(intlLocale(locale), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })} ${(tMeal && m.mealType in MEAL_LABEL ? tMeal(m.mealType) : MEAL_LABEL[m.mealType]) ?? m.mealType}`);
      return [b.label, ...meals.slice(0, 2)].join(" · ") + (meals.length > 2 ? ` +${meals.length - 2}` : "");
    })
    .join("; ");
}

/**
 * The named people going for one duty on an order (#136, Sharath 2026-12-01): chips with a remove button, "2 of 3 picked" against the saved
 * count, and "+ Add person" listing saved staff and team members, each free or booked on another order at the same date and meal. A booked
 * person can still be picked; the warning then stays under their chip. Picks save at once, apart from the counts' Save.
 */
export function StaffPicks({ orderId, eventId, duty, planned, picks, people, canEdit }: { orderId: string | null; eventId: string; duty: StaffDuty; planned: number; picks: PickedPerson[]; people: PickOption[]; canEdit: boolean }) {
  const router = useRouter();
  const t = useTranslations("staffing.picks");
  const tMeal = useTranslations("mealType");
  const tCommon = useTranslations("common");
  const locale = useLocale() as Locale;
  const booked = (bookings: BookingView[]) => bookingText(bookings, tMeal as Translate, locale);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<Record<string, string>>({});
  const mine = picks.filter((p) => p.duty === duty);
  // People whose usual duty is this one come first; the server already sorted by name.
  const options = [...people.filter((p) => p.defaultDuty === duty), ...people.filter((p) => p.defaultDuty !== duty)].map((p) => ({
    value: p.key,
    label: p.name,
    hint: p.bookings.length ? t("booked", { list: booked(p.bookings) }) : t("free"),
  }));

  async function add(key: string) {
    const person = people.find((p) => p.key === key);
    if (!person || pending) return;
    setPending(true);
    setError(null);
    try {
      const result = await assignStaffAction(orderId, eventId, person.staffMemberId ? { staffMemberId: person.staffMemberId } : { memberId: person.memberId! }, duty);
      if (!result.ok) return setError(result.error);
      if (result.bookings.length) setWarnings((w) => ({ ...w, [result.assignmentId]: t("alsoBooked", { list: booked(result.bookings) }) }));
      router.refresh();
    } catch {
      // A thrown action (network, a 404 after the event moved) must not leave the picker on "Saving…".
      setError(t("couldNotSave"));
    } finally {
      setPending(false);
    }
  }

  async function remove(id: string) {
    setPending(true);
    setError(null);
    try {
      const result = await removeAssignmentAction(orderId, id);
      if (!result.ok) return setError(result.error);
      router.refresh();
    } catch {
      setError(t("couldNotSave"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3" data-testid={`staff-picks-${duty}`}>
      <span className="text-sm text-muted-foreground">{planned > 0 ? t("picked", { count: mine.length, planned }) : t("pickedOnly", { count: mine.length })}</span>
      {mine.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {mine.map((p) => (
            <li key={p.id} className="flex flex-col gap-0.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-1 pr-1 pl-3 text-sm font-medium text-primary">
                {p.name}
                {canEdit && (
                  <button type="button" aria-label={t("remove", { name: p.name })} disabled={pending} onClick={() => void remove(p.id)} className="rounded-full p-1 hover:bg-primary/20 disabled:opacity-50">
                    <X className="size-3.5" />
                  </button>
                )}
              </span>
              {warnings[p.id] && <span className="text-xs text-warning">{warnings[p.id]}</span>}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <SearchableSelect
          aria-label={t("add")}
          placeholder={pending ? tCommon("saving") : t("addPlaceholder")}
          searchPlaceholder={t("search")}
          emptyLabel={t("empty")}
          disabled={pending}
          options={options}
          value=""
          onValueChange={(key) => void add(key)}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
