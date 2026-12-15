"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const STATUSES = ["DRAFT", "SENT", "VIEWED", "CHANGES_REQUESTED", "ACCEPTED", "REJECTED"] as const;

export function QuotationsFilterBar() {
  const t = useTranslations();
  const STATUS_OPTIONS = [{ value: "ALL", label: t("orders.list.filters.allStatus") }, ...STATUSES.map((value) => ({ value, label: t(`quotationStatus.${value}`) }))];
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function updateStatus(value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === "ALL") params.delete("status");
    else params.set("status", value);
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <Select
      items={Object.fromEntries(STATUS_OPTIONS.map((o) => [o.value, o.label]))}
      value={searchParams.get("status") ?? "ALL"}
      onValueChange={(v) => updateStatus(v ?? "ALL")}
    >
      <SelectTrigger aria-label={t("quotations.filter.aria")} className="w-52">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {STATUS_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
