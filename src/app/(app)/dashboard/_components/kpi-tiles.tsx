import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@platterly/messages";
import { formatFor } from "@/lib/money/format";
import type { KitchenMoney } from "@platterly/contract/money";
import { Banknote, CalendarDays, ChevronRight, FileText, IndianRupee,ShoppingBag, Users, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "cn";

interface Tile {
  key: string;
  href: string;
  icon: LucideIcon;
  chip: string;
  value: string;
  label: string;
  note: string;
  noteVariant: "danger" | "success" | "warning" | "neutral";
}

interface KpiTilesProps {
  showOrders: boolean;
  showMoney: boolean;
  showQuotations: boolean;
  activeOrders: number;
  needAttention: number;
  upcomingEvents: number;
  rangeGuests: number;
  pendingRevenue: number;
  pendingRevenueOrders: number;
  openQuotations: number;
  quotationsAwaiting: number;
  km: KitchenMoney;
}

/** The row of five headline numbers. A tile shows only when the role may see what it counts. */
export async function KpiTiles(props: KpiTilesProps) {
  const t = await getTranslations("dashboard.kpi");
  const locale = (await getLocale()) as Locale;
  const tiles: Tile[] = [
    props.showOrders && {
      key: "active",
      href: "/orders",
      icon: ShoppingBag,
      chip: "bg-primary/10 text-primary",
      value: String(props.activeOrders),
      label: t("activeOrders"),
      note: props.needAttention > 0 ? t("needAttention", { count: props.needAttention }) : t("allOnTrack"),
      noteVariant: props.needAttention > 0 ? "danger" : "success",
    },
    props.showOrders && {
      key: "events",
      href: "/calendar",
      icon: CalendarDays,
      chip: "bg-info/10 text-info",
      value: String(props.upcomingEvents),
      label: t("upcomingEvents"),
      note: t("notDateFiltered"),
      noteVariant: "neutral",
    },
    props.showOrders && {
      key: "guests",
      href: "/calendar",
      icon: Users,
      chip: "bg-success/10 text-success",
      value: formatFor(props.km).number(props.rangeGuests),
      label: t("totalGuests"),
      note: t("byEventDate"),
      noteVariant: "success",
    },
    props.showMoney && {
      key: "revenue",
      href: "/orders",
      icon: props.km.currency === "INR" ? IndianRupee : Banknote,
      chip: "bg-primary/10 text-primary",
      value: formatFor(props.km).money(props.pendingRevenue, "auto"),
      label: t("pendingRevenue"),
      note: t("orders", { count: props.pendingRevenueOrders }),
      noteVariant: "warning",
    },
    props.showQuotations && {
      key: "quotations",
      href: "/quotations",
      icon: FileText,
      chip: "bg-destructive/10 text-destructive",
      value: String(props.openQuotations),
      label: t("quotations"),
      note: t("awaitingResponse", { count: props.quotationsAwaiting }),
      noteVariant: "warning",
    },
  ].filter((tile): tile is Tile => Boolean(tile));

  if (tiles.length === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
      {tiles.map((tile) => (
        <Link
          key={tile.key}
          href={tile.href}
          className="group flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-colors hover:bg-muted/50 sm:flex-row sm:items-center sm:gap-3 xl:flex-col xl:items-stretch"
        >
          <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", tile.chip)}>
            <tile.icon className="size-5" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 text-lg font-semibold tracking-tight break-words sm:text-xl">{tile.value}</span>
              <ChevronRight className="hidden size-4 shrink-0 text-muted-foreground sm:block" />
            </div>
            <span className={cn("text-sm text-muted-foreground", locale === "en" && "whitespace-nowrap")}>{tile.label}</span>
            <Badge variant={tile.noteVariant} className="self-start px-2 py-0.5 text-[11px]">
              {tile.note}
            </Badge>
          </div>
        </Link>
      ))}
    </div>
  );
}
