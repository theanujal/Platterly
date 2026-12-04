"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ORDER_STATUS_ORDER } from "@/modules/orders/order-status";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function OrdersFilterBar({ eventTypes }: { eventTypes: { id: string; name: string }[] }) {
  const tOrder = useTranslations("orderStatus");
  const tKind = useTranslations("orderKind");
  const t = useTranslations("orders.list.filters");
  const ORDER_KIND_OPTIONS = [{ value: "ALL", label: t("allTypes") }, ...(["SINGLE", "MULTI"] as const).map((value) => ({ value, label: tKind(value) }))];
  const STATUS_OPTIONS = [{ value: "ALL", label: t("allStatus") }, ...ORDER_STATUS_ORDER.map((value) => ({ value, label: tOrder(value) }))];
  const eventTypeOptions = [{ value: "ALL", label: t("allEventTypes") }, ...eventTypes.map((t) => ({ value: t.id, label: t.name }))];

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === "" || value === "ALL") params.delete(key);
    else params.set(key, value);
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <>
      <Select
        items={Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, o.label]))}
        value={searchParams.get("status") ?? "ALL"}
        onValueChange={(v) => updateParam("status", v ?? "ALL")}
      >
        <SelectTrigger aria-label={t("statusAria")} className="w-64">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="w-auto min-w-(--anchor-width)">
          {STATUS_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        items={Object.fromEntries(eventTypeOptions.map((o) => [o.value, o.label]))}
        value={searchParams.get("eventType") ?? "ALL"}
        onValueChange={(v) => updateParam("eventType", v ?? "ALL")}
      >
        <SelectTrigger aria-label={t("eventTypeAria")} className="w-52">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="w-auto min-w-(--anchor-width)">
          {eventTypeOptions.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        items={Object.fromEntries(ORDER_KIND_OPTIONS.map((o) => [o.value, o.label]))}
        value={searchParams.get("orderKind") ?? "ALL"}
        onValueChange={(v) => updateParam("orderKind", v ?? "ALL")}
      >
        <SelectTrigger aria-label={t("orderTypeAria")} className="w-40">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="w-auto min-w-(--anchor-width)">
          {ORDER_KIND_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
