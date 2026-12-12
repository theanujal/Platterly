"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { MenuSelectionStatus } from "@/generated/prisma/enums";
import { MENU_SELECTION_STATUS_ORDER } from "@/modules/orders/order-status";

/** "All Status" first, then every approval status in workflow order, labels in the person's language. */
export function statusFilterOptions(allLabel: string, statusLabel: (status: MenuSelectionStatus) => string) {
  return [{ value: "ALL", label: allLabel }, ...MENU_SELECTION_STATUS_ORDER.map((status) => ({ value: status, label: statusLabel(status) }))];
}

export function MenuApprovalsFilterBar() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const t = useTranslations("menuApprovals.filter");
  const tStatus = useTranslations("menuApprovalStatus");
  const options = statusFilterOptions(t("all"), (status) => tStatus(status));

  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === "" || value === "ALL") params.delete(key);
    else params.set(key, value);
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <Select
      items={Object.fromEntries(options.map((o) => [o.value, o.label]))}
      value={searchParams.get("status") ?? "ALL"}
      onValueChange={(v) => updateParam("status", v ?? "ALL")}
    >
      <SelectTrigger aria-label={t("ariaLabel")} className="w-56">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
