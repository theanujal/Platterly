"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronDown, ChefHat, FileText, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLinkItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/**
 * The header's primary action: "New Order", with a chevron for the other quick starts (the old Quick Actions card).
 * Each entry only appears when the role may use it; with none besides the order there is no chevron.
 */
export function NewOrderMenu({ allowed }: { allowed: { order: boolean; quotation: boolean; lead: boolean; catalog: boolean } }) {
  const t = useTranslations("dashboard.newOrder");
  const others = [
    allowed.quotation && { href: "/quotations/new", label: t("quotation"), icon: FileText },
    allowed.lead && { href: "/customers", label: t("lead"), icon: Users },
    allowed.catalog && { href: "/menu-catalog", label: t("catalog"), icon: ChefHat },
  ].filter((entry): entry is { href: string; label: string; icon: typeof FileText } => Boolean(entry));

  if (!allowed.order && others.length === 0) return null;

  return (
    <div className="inline-flex">
      {allowed.order ? (
        <Button render={<Link href="/orders/new" />} nativeButton={false} className={others.length > 0 ? "rounded-r-none" : undefined}>
          <Plus /> {t("newOrder")}
        </Button>
      ) : null}
      {others.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                aria-label={t("moreWays")}
                className={allowed.order ? "rounded-l-none border-l border-primary-foreground/30 px-3" : undefined}
              />
            }
          >
            {allowed.order ? <ChevronDown /> : <>{t("create")} <ChevronDown /></>}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {others.map((entry) => (
              <DropdownMenuLinkItem key={entry.href} render={<Link href={entry.href} />}>
                <entry.icon />
                {entry.label}
              </DropdownMenuLinkItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
