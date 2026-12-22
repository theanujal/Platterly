"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTimeZone, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";
import { DEFAULT_TIME_ZONE, instant } from "@/lib/time/timezone";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { dateOfValue, joinSlotTime, timeOfValue } from "@/modules/logistics/slot-time";
import { ChevronLeft, ChevronRight, Copy, Lock, MapPin, Truck } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DISPATCH_STATUSES, DISPATCH_STATUS_TONE, SETUP_STATUSES } from "@/modules/logistics/labels";
import type { DispatchStatus } from "@/generated/prisma/enums";
import { cn } from "cn";
import { SummaryCard } from "../../orders/_components/order-form-parts";
import { DateTile } from "../../orders/_components/event-venues-editor";
import { saveLogisticsAction, type LogisticsForm } from "../event-ops-actions";

/** The vehicle types offered; a type typed in earlier (free text) is kept and shown too. English in every language (Sharath 2026-12-22, L2 area 6 decision 4). */
const VEHICLE_TYPES = ["Tempo", "Van", "Mini truck", "Truck", "Car", "Other"];

const EMPTY_FORM: LogisticsForm = { vehicleType: "", vehicleNumber: "", driverName: "", driverPhone: "", dispatchPlannedAt: "", dispatchStatus: "NOT_DISPATCHED", setupStatus: "NOT_STARTED", setupTime: "" };

export interface LogisticsEntry {
  form: LogisticsForm;
  /** Real moments (ISO), stamped when the dispatch status moved. */
  dispatchedAt: string | null;
  deliveredAt: string | null;
}

type Venue = { venue: string | null; address: string | null; contact: string | null; instructions: string | null };
export interface LogisticsAddress extends Venue {
  days: (Venue & { key: string; date: string; meal: string })[];
}

const dayText = (isoDay: string, locale: Locale) => new Date(`${isoDay}T00:00:00Z`).toLocaleDateString(intlLocale(locale), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const stamp = (iso: string, locale: Locale, timeZone: string) => instant(iso, timeZone, intlLocale(locale), { dateStyle: "medium", timeStyle: "short" });
const place = (v: Venue) => [v.venue, v.address].filter(Boolean).join(", ");

/**
 * Vehicle, driver, dispatch and setup. When the venue differs by event (`slots`, two or more) there is one record per event, each with its own
 * delivery address, in the same list-and-form design as the event venues on Order Details; when the venue is the same for all it is one record. It opens once
 * the order is sent to the kitchen (`state`). The address shown is the order's own venue details.
 */
export function LogisticsCard({
  orderId,
  eventId,
  entries,
  slots,
  eventDate,
  address,
  canEdit,
  state,
}: {
  orderId: string | null;
  eventId: string;
  entries: Record<string, LogisticsEntry>;
  slots: { key: string; date: string; title: string }[];
  /** The event's own day (ISO), what "Leaves at" and "Setup time" are picked on when there is one record (#138). */
  eventDate: string | null;
  address: LogisticsAddress | null;
  canEdit: boolean;
  state: "open" | "notYet" | "completed";
}) {
  const router = useRouter();
  const t = useTranslations("staffing.logistics");
  const tDispatch = useTranslations("dispatchStatus");
  const tSetup = useTranslations("setupStatus");
  const tCommon = useTranslations("common");
  const locale = useLocale() as Locale;
  const timeZone = useTimeZone() ?? DEFAULT_TIME_ZONE;
  const dispatchLabels = Object.fromEntries(DISPATCH_STATUSES.map((s) => [s, tDispatch(s)]));
  const setupLabels = Object.fromEntries(SETUP_STATUSES.map((s) => [s, tSetup(s)]));
  const perEvent = slots.length >= 2;
  const keys = perEvent ? slots.map((slot) => slot.key) : [""];
  const editable = canEdit && state === "open";
  // An event with no record of its own yet starts from the event's earlier record (an order that had one event), and an empty one otherwise.
  // When the venue is the same for all again, the one form starts from the first event's record, so nothing entered per event is lost from view.
  const startFor = (key: string): LogisticsEntry => entries[key] ?? { form: entries[""]?.form ?? (key === "" ? Object.values(entries)[0]?.form : undefined) ?? EMPTY_FORM, dispatchedAt: null, deliveredAt: null };
  const [forms, setForms] = useState<Record<string, LogisticsForm>>(() => Object.fromEntries(keys.map((key) => [key, startFor(key).form])));
  const [activeKey, setActiveKey] = useState(keys[0]);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // "Different day" ticked by hand, per event and field: food that leaves the night before (#138).
  const [otherDay, setOtherDay] = useState<Record<string, boolean>>({});

  const active = keys.includes(activeKey) ? activeKey : keys[0];
  const activeIndex = keys.indexOf(active);
  const form = forms[active] ?? startFor(active).form;
  const entry = startFor(active);
  const slot = slots.find((candidate) => candidate.key === active);
  const set = <K extends keyof LogisticsForm>(key: K, value: LogisticsForm[K]) => {
    setSavedKey(null);
    setForms((prev) => ({ ...prev, [active]: { ...(prev[active] ?? startFor(active).form), [key]: value } }));
  };
  const addressFor = (key: string): Venue | null => (address ? (address.days.find((day) => day.key === key) ?? address) : null);

  async function save() {
    setPending(true);
    setError(null);
    const result = await saveLogisticsAction(orderId, eventId, form, active);
    setPending(false);
    if (!result.ok) return setError(result.error);
    setSavedKey(active);
    router.refresh();
  }

  const field = (id: string, label: string, key: keyof LogisticsForm, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} disabled={!editable} value={form[key]} onChange={(e) => set(key, e.target.value)} {...props} />
    </div>
  );

  /**
   * "Leaves at" and "Setup time": only the time, on the event's own date (#138). "Different day" brings back the full date and time; it starts
   * ticked when a saved time is on another day, and unticking it moves the time back onto the event's date.
   */
  const timeField = (id: string, label: string, key: "dispatchPlannedAt" | "setupTime") => {
    const day = slot?.date ?? eventDate;
    const value = form[key];
    const flag = `${active}:${key}`;
    const other = !day || (otherDay[flag] ?? (value !== "" && dateOfValue(value) !== day));
    return (
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id}>{label}</Label>
        {other ? (
          <Input id={id} type="datetime-local" disabled={!editable} value={value} onChange={(e) => set(key, e.target.value)} />
        ) : (
          <div className="flex items-center gap-3">
            <span className="shrink-0 text-sm text-muted-foreground">{dayText(day, locale)}</span>
            <Input id={id} type="time" disabled={!editable} value={timeOfValue(value)} onChange={(e) => set(key, joinSlotTime(day, e.target.value))} />
          </div>
        )}
        {day && editable && (
          <Label className="flex items-center gap-2 text-xs font-normal text-muted-foreground">
            <Checkbox
              checked={other}
              onCheckedChange={(checked) => {
                setOtherDay((prev) => ({ ...prev, [flag]: checked === true }));
                if (checked !== true && value) set(key, joinSlotTime(day, timeOfValue(value)));
              }}
            />
            {t("differentDay")}
          </Label>
        )}
      </div>
    );
  };

  const vehicleOptions = VEHICLE_TYPES.includes(form.vehicleType) || !form.vehicleType ? VEHICLE_TYPES : [form.vehicleType, ...VEHICLE_TYPES];
  // Half-width sections (Vehicle | Driver) stack their fields; the full-width Schedule & Status runs two across.
  const section = (title: string, children: React.ReactNode, wide = false) => (
    <div className="flex flex-col gap-3 border-t border-border pt-5">
      <h3 className="text-base font-semibold">{title}</h3>
      <div className={wide ? "grid grid-cols-1 gap-4 @xl:grid-cols-2" : "grid grid-cols-1 gap-4"}>{children}</div>
    </div>
  );
  const status = (id: string, label: string, key: "dispatchStatus" | "setupStatus", labels: Record<string, string>, options: readonly string[]) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select items={labels} value={form[key]} disabled={!editable} onValueChange={(v) => set(key, v ?? form[key])}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((s) => (
            <SelectItem key={s} value={s}>
              {labels[s]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
  const toneOf = (value: string) => DISPATCH_STATUS_TONE[value as DispatchStatus] ?? "neutral";
  const labelOf = (value: string) => dispatchLabels[value] ?? value;

  const here = addressFor(active);
  const addressBlock = here && (
    <div className="rounded-lg bg-muted p-3 text-sm" data-testid="delivery-address">
      <p className="font-medium">{t("address")}</p>
      <p className="mt-1 flex items-start gap-2">
        <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span>{place(here) || t("noVenue")}</span>
      </p>
      {here.contact && <p className="text-muted-foreground">{t("contact", { contact: here.contact })}</p>}
      {here.instructions && <p className="text-muted-foreground">{here.instructions}</p>}
    </div>
  );

  return (
    <div data-testid="logistics-card" className="@container min-w-0" onKeyDown={(e) => e.key === "Enter" && e.target instanceof HTMLInputElement && e.preventDefault()}>
      <SummaryCard
        icon={Truck}
        title={t("title")}
        titleExtra={!perEvent ? <Badge variant={toneOf(form.dispatchStatus)}>{labelOf(form.dispatchStatus)}</Badge> : undefined}
        description={perEvent ? t("descriptionPerEvent") : t("description")}
      >
        {state !== "open" && (
          <div role="status" className="flex items-start gap-3 rounded-lg border border-info/30 bg-info/10 p-3 text-sm" data-testid="logistics-closed">
            <Lock className="mt-0.5 size-4 shrink-0 text-info" />
            <p>{state === "completed" ? t("completed") : t("notYet")}</p>
          </div>
        )}

        {perEvent && (
          <div className="flex flex-col gap-3" data-testid="logistics-events">
            <p className="text-sm text-muted-foreground">{t("events", { count: slots.length })}</p>
            <nav aria-label={t("eventsNav")} className="flex gap-2 overflow-x-auto pb-1">
              {slots.map((item) => {
                const isActive = item.key === active;
                const there = addressFor(item.key);
                const dispatch = forms[item.key]?.dispatchStatus ?? startFor(item.key).form.dispatchStatus;
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-current={isActive}
                    onClick={() => setActiveKey(item.key)}
                    className={cn("flex min-w-64 max-w-80 flex-1 items-start gap-3 rounded-xl border bg-card p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50", isActive ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50")}
                  >
                    <DateTile date={item.date} active={isActive} />
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{item.title}</span>
                        <Badge variant={toneOf(dispatch)}>{labelOf(dispatch)}</Badge>
                      </span>
                      <span className={cn("mt-1 flex items-start gap-1.5 text-xs", there && place(there) ? "text-muted-foreground" : "text-warning")}>
                        <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        <span className="line-clamp-2">{there && place(there) ? place(there) : t("venuePending")}</span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </nav>
            <div className="flex items-center gap-3" data-testid="logistics-event-header">
              {slot && <DateTile date={slot.date} active />}
              <h3 className="min-w-0 flex-1 text-lg font-semibold">{slot?.title}</h3>
              <div className="flex shrink-0 items-center gap-2">
                {editable && (
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button type="button" variant="outline" size="md" />}>
                      <Copy />
                      <span className="max-sm:sr-only">{t("copy")}</span>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {slots.map((item) =>
                        item.key === active ? null : (
                          <DropdownMenuItem
                            key={item.key}
                            onClick={() => {
                              const from = forms[item.key] ?? startFor(item.key).form;
                              setSavedKey(null);
                              setForms((prev) => ({ ...prev, [active]: { ...(prev[active] ?? startFor(active).form), vehicleType: from.vehicleType, vehicleNumber: from.vehicleNumber, driverName: from.driverName, driverPhone: from.driverPhone } }));
                            }}
                          >
                            {item.title}
                          </DropdownMenuItem>
                        ),
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
                <Button type="button" variant="outline" size="icon" aria-label={t("previousEvent")} disabled={activeIndex === 0} onClick={() => setActiveKey(keys[activeIndex - 1])}>
                  <ChevronLeft />
                </Button>
                <Button type="button" variant="outline" size="icon" aria-label={t("nextEvent")} disabled={activeIndex === keys.length - 1} onClick={() => setActiveKey(keys[activeIndex + 1])}>
                  <ChevronRight />
                </Button>
              </div>
            </div>
          </div>
        )}

        {addressBlock}

        {/* Divs, not a form: this card also sits inside the order page's own form. */}
        <div className="grid grid-cols-1 gap-x-5 @xl:grid-cols-2">
        {section(
          t("vehicle"),
          <>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="lg-vehicle-type">{t("vehicleType")}</Label>
              <Select items={Object.fromEntries(vehicleOptions.map((v) => [v, v]))} value={form.vehicleType} disabled={!editable} onValueChange={(v) => set("vehicleType", v ?? "")}>
                <SelectTrigger id="lg-vehicle-type" className="w-full">
                  <SelectValue placeholder={t("vehicleTypePlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {vehicleOptions.map((v) => (
                    <SelectItem key={v} value={v}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {field("lg-vehicle-number", t("vehicleNumber"), "vehicleNumber", { placeholder: t("vehicleNumberPlaceholder") })}
          </>,
        )}
        {section(
          t("driver"),
          <>
            {field("lg-driver", t("driverName"), "driverName", { placeholder: t("driverNamePlaceholder") })}
            {field("lg-driver-phone", t("driverPhone"), "driverPhone", { type: "tel", placeholder: t("driverPhonePlaceholder") })}
          </>,
        )}
        </div>
        {section(
          t("schedule"),
          <>
            {timeField("lg-planned", t("leavesAt"), "dispatchPlannedAt")}
            {status("lg-dispatch", t("dispatchStatus"), "dispatchStatus", dispatchLabels, DISPATCH_STATUSES)}
            {status("lg-setup", t("setupStatus"), "setupStatus", setupLabels, SETUP_STATUSES)}
            {timeField("lg-setup-time", t("setupTime"), "setupTime")}
          </>,
          true,
        )}

        {(entry.dispatchedAt || entry.deliveredAt) && (
          <p className="text-sm text-muted-foreground">
            {entry.dispatchedAt && <>{t("left", { when: stamp(entry.dispatchedAt, locale, timeZone) })} </>}
            {entry.deliveredAt && t("delivered", { when: stamp(entry.deliveredAt, locale, timeZone) })}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {editable && (
          <div className="flex items-center gap-3">
            <Button type="button" disabled={pending} onClick={() => void save()}>
              {pending ? tCommon("saving") : perEvent ? t("saveEvent", { title: slot?.title ?? t("event") }) : t("save")}
            </Button>
            {savedKey === active && (
              <span role="status" className="text-sm text-muted-foreground">
                {t("saved")}
              </span>
            )}
          </div>
        )}
      </SummaryCard>
    </div>
  );
}
