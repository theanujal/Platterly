import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StageSelect } from "./stage-select";
import { useLocale, useTimeZone, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { DEFAULT_TIME_ZONE } from "@/lib/time/timezone";
import { formatDate, priority, useMenuName, usePriorityLabel, type ProductionCardMenuSelection } from "./production-card";

const HEAD = "h-12 px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase";

/** The Kitchen Dashboard's list view: one row per confirmed menu, same data as the cards, stage changeable inline. */
export function ProductionList({ menuSelections }: { menuSelections: (ProductionCardMenuSelection & { event: { order: { orderNumber: string | null } | null } })[] }) {
  const t = useTranslations("kitchenDashboard.board");
  const locale = useLocale() as Locale;
  const timeZone = useTimeZone() ?? DEFAULT_TIME_ZONE;
  const priorityLabel = usePriorityLabel();
  const menuName = useMenuName();
  return (
    // overflow-x-auto, not hidden: a wider table (narrow screens, longer languages) scrolls inside the box instead of hiding the Stage column.
    <div className="overflow-x-auto rounded-xl bg-card ring-1 ring-foreground/10">
      <Table>
        <TableHeader className="bg-muted">
          <TableRow>
            <TableHead className={HEAD}>{t("columns.order")}</TableHead>
            <TableHead className={HEAD}>{t("columns.customer")}</TableHead>
            <TableHead className={HEAD}>{t("columns.eventType")}</TableHead>
            <TableHead className={HEAD}>{t("columns.menu")}</TableHead>
            <TableHead className={HEAD}>{t("columns.guests")}</TableHead>
            <TableHead className={HEAD}>{t("columns.date")}</TableHead>
            <TableHead className={HEAD}>{t("columns.when")}</TableHead>
            <TableHead className={HEAD}>{t("columns.stage")}</TableHead>
            <TableHead className={`${HEAD} w-12`}><span className="sr-only">{t("columns.viewDetails")}</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {menuSelections.map((ms) => {
            const pr = priority(ms.event.startDate, timeZone);
            return (
              <TableRow key={ms.id}>
                <TableCell className="px-3 py-3 font-semibold text-primary">
                  <Link href={`/kitchen-dashboard/${ms.id}`} className="hover:underline">
                    {ms.event.order?.orderNumber ?? "—"}
                  </Link>
                </TableCell>
                <TableCell className="px-3 py-3">
                  <Link href={`/kitchen-dashboard/${ms.id}`} className="font-semibold hover:underline">
                    {ms.event.customer.name}
                  </Link>
                </TableCell>
                <TableCell className="px-3 py-3 text-sm">{ms.event.eventType.name}</TableCell>
                <TableCell className="px-3 py-3 text-sm">{menuName(ms.event.eventType.menus)}</TableCell>
                <TableCell className="px-3 py-3 text-sm">{ms.event.guestCount ?? 0}</TableCell>
                <TableCell className="px-3 py-3 text-sm text-muted-foreground">{formatDate(ms.event.startDate, locale)}</TableCell>
                <TableCell className="px-3 py-3">
                  <Badge variant={pr.variant}>{priorityLabel(pr)}</Badge>
                </TableCell>
                <TableCell className="px-3 py-3">
                  <StageSelect menuSelectionId={ms.id} currentStage={ms.kitchenProductionStatus} />
                </TableCell>
                <TableCell className="px-3 py-3 text-right">
                  <Link
                    href={`/kitchen-dashboard/${ms.id}`}
                    aria-label={t("viewDetailsFor", { name: ms.event.customer.name })}
                    title={t("columns.viewDetails")}
                    className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <ChevronRight className="size-5" />
                  </Link>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
