import Link from "next/link";
import { User, CalendarDays, MapPin, Phone } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { longDate } from "@/modules/invoices/invoice-format";
import { docMoney } from "@/lib/money/format";
import { TableCell } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { RecordPaymentButton } from "./record-payment-button";

/** One overdue order (from `listOverdueOrders`). */
export interface OverdueRow {
  id: string;
  orderNumber: string | null;
  customer: { name: string; phone: string };
  venue: string | null;
  eventEndDate: Date;
  eventType: { name: string } | null;
  daysOverdue: number;
  total: number;
  paid: number;
  balance: number;
}

export function OverdueBadge({ days }: { days: number }) {
  const t = useTranslations("invoices.overdue");
  return <Badge variant="danger">{t("days", { count: days, n: String(days) })}</Badge>;
}

/** The three numbers above the list: how many orders, how much is owed, the longest wait. */
// `currency`: the kitchen's (W4); orders carry none of their own.
export function OverdueTiles({ rows, currency }: { rows: OverdueRow[]; currency?: string }) {
  const amount = docMoney(currency);
  const t = useTranslations("invoices.overdue");
  const totalOwed = rows.reduce((sum, r) => sum + r.balance, 0);
  const longest = Math.max(0, ...rows.map((r) => r.daysOverdue));
  const tiles = [
    { label: t("tiles.count"), value: String(rows.length), testId: "overdue-count" },
    { label: t("tiles.owed"), value: amount(totalOwed), testId: "overdue-total" },
    { label: t("tiles.longest"), value: rows.length ? t("days", { count: longest, n: String(longest) }) : "—", testId: "overdue-longest" },
  ];
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {tiles.map((t) => (
        <div key={t.label} className="flex flex-col gap-1 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <span className="text-xs text-muted-foreground">{t.label}</span>
          <span className="text-xl font-bold tabular-nums" data-testid={t.testId}>
            {t.value}
          </span>
        </div>
      ))}
    </div>
  );
}

/** "16 Dec 2026 · Wedding": the date in the person's language, the (typed) event type as it is. */
function EventLine({ r }: { r: OverdueRow }) {
  const locale = useLocale() as Locale;
  return <>{[longDate(r.eventEndDate, locale), r.eventType?.name].filter(Boolean).join(" · ")}</>;
}

function Action({ r, canRecord }: { r: OverdueRow; canRecord: boolean }) {
  const t = useTranslations("invoices.overdue");
  return canRecord ? <RecordPaymentButton orderId={r.id} orderLabel={r.orderNumber ?? t("orderFallback")} total={r.total} paid={r.paid} balance={r.balance} /> : null;
}

export function OverdueCard({ r, canRecord, canOpenOrders, currency }: { r: OverdueRow; canRecord: boolean; canOpenOrders: boolean; currency?: string }) {
  const amount = docMoney(currency);
  const t = useTranslations("invoices");
  return (
    <div className="relative flex h-full flex-col gap-4 p-5" data-testid="overdue-card">
      <div className="flex items-start justify-between gap-3">
        <span className="text-sm font-semibold text-primary">{r.orderNumber ?? t("list.columns.order")}</span>
        <OverdueBadge days={r.daysOverdue} />
      </div>
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <User className="size-5" />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          {canOpenOrders ? (
            <Link href={`/orders/${r.id}`} className="truncate text-base font-semibold outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">
              {r.customer.name}
            </Link>
          ) : (
            <span className="truncate text-base font-semibold">{r.customer.name}</span>
          )}
          <a href={`tel:${r.customer.phone}`} className="relative z-10 flex items-center gap-1.5 text-sm text-muted-foreground hover:underline">
            <Phone className="size-3.5 shrink-0" />
            {r.customer.phone}
          </a>
          <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
            <CalendarDays className="size-3.5 shrink-0" />
            <span className="truncate">
              <EventLine r={r} />
            </span>
          </span>
          {r.venue && (
            <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
              <MapPin className="size-3.5 shrink-0" />
              <span className="truncate">{r.venue}</span>
            </span>
          )}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm tabular-nums">
        <dt className="text-muted-foreground">{t("overdue.columns.total")}</dt>
        <dd className="text-right font-medium">{amount(r.total)}</dd>
        <dt className="text-muted-foreground">{t("overdue.columns.paid")}</dt>
        <dd className="text-right font-medium text-success">{amount(r.paid)}</dd>
      </dl>
      <div className="mt-auto flex items-end justify-between gap-3 border-t border-border pt-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">{t("overdue.columns.balance")}</span>
          <span className="text-xl font-bold text-destructive">{amount(r.balance)}</span>
        </div>
        <Action r={r} canRecord={canRecord} />
      </div>
    </div>
  );
}

export function OverdueListCells({ r, canRecord, currency }: { r: OverdueRow; canRecord: boolean; currency?: string }) {
  const amount = docMoney(currency);
  return (
    <>
      {/* The event sits under the order number (was its own column), so the Record payment column fits at 1280 px instead of past the table's edge. */}
      <TableCell className="min-w-40 px-3 py-3 whitespace-normal">
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold text-primary">{r.orderNumber ?? "—"}</span>
          <span className="text-xs text-muted-foreground">
            <EventLine r={r} />
          </span>
        </div>
      </TableCell>
      <TableCell className="px-3 py-3">
        <div className="flex flex-col gap-0.5">
          <span className="max-w-44 truncate font-semibold">{r.customer.name}</span>
          <a href={`tel:${r.customer.phone}`} className="relative z-10 text-xs text-muted-foreground hover:underline">
            {r.customer.phone}
          </a>
        </div>
      </TableCell>
      <TableCell className="px-3 py-3">
        <OverdueBadge days={r.daysOverdue} />
      </TableCell>
      <TableCell className="px-3 py-3 font-medium tabular-nums">{amount(r.total)}</TableCell>
      <TableCell className="px-3 py-3 font-medium text-success tabular-nums">{amount(r.paid)}</TableCell>
      <TableCell className="px-3 py-3 font-semibold text-destructive tabular-nums">{amount(r.balance)}</TableCell>
      <TableCell className="px-3 py-3">
        <Action r={r} canRecord={canRecord} />
      </TableCell>
    </>
  );
}
