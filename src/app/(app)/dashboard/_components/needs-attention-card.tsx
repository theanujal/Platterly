import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CalendarClock, CheckCircle2, ChevronRight, CircleAlert, ClipboardCheck, MessageSquareText, ShieldCheck, type LucideIcon } from "lucide-react";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatFor } from "@/lib/money/format";
import type { KitchenMoney } from "@platterly/contract/money";

interface NeedsAttentionCardProps {
  overdue: { count: number; amount: number; top: { customerName: string; orderNumber: string | null; balance: number } | null };
  pendingReviewOrders: number;
  awaitingApprovalOrders: number;
  quotationsAwaitingResponse: number;
  showMoney: boolean;
  showOrders: boolean;
  showQuotations: boolean;
  km: KitchenMoney;
}

interface Item {
  href: string;
  icon: LucideIcon;
  tone: string;
  title: string;
  detail?: string;
}

const MAX_ITEMS = 6;

/** What needs a decision today, each one a direct link to where it is dealt with. */
export async function NeedsAttentionCard({ overdue, pendingReviewOrders, awaitingApprovalOrders, quotationsAwaitingResponse, showMoney, showOrders, showQuotations, km }: NeedsAttentionCardProps) {
  const t = await getTranslations("dashboard.needsAttention");
  const { money } = formatFor(km);
  const items: Item[] = [
    showMoney &&
      overdue.count > 0 && {
        href: "/orders",
        icon: CalendarClock,
        tone: "bg-destructive/10 text-destructive",
        title: t("paymentsOverdue", { count: overdue.count }),
        detail: overdue.top
          ? t("overdueDetail", { amount: money(overdue.amount), customer: overdue.top.customerName, hasOrder: overdue.top.orderNumber ? "yes" : "no", order: overdue.top.orderNumber ?? "", more: overdue.count > 1 ? overdue.count - 1 : 0 })
          : t("overdueBalance", { amount: money(overdue.amount) }),
      },
    showOrders &&
      pendingReviewOrders > 0 && {
        href: "/orders?status=PENDING_REVIEW",
        icon: ClipboardCheck,
        tone: "bg-primary/10 text-primary",
        title: t("ordersAwaitingConfirmation", { count: pendingReviewOrders }),
      },
    showQuotations &&
      quotationsAwaitingResponse > 0 && {
        href: "/quotations?status=SENT",
        icon: MessageSquareText,
        tone: "bg-info/10 text-info",
        title: t("quotationsAwaiting", { count: quotationsAwaitingResponse }),
      },
    showOrders &&
      awaitingApprovalOrders > 0 && {
        href: "/orders?status=AWAITING_CUSTOMER_APPROVAL",
        icon: ShieldCheck,
        tone: "bg-warning/10 text-warning",
        title: t("menuApprovalsPending", { count: awaitingApprovalOrders }),
        detail: t("waitingForMenu"),
      },
  ].filter((item): item is Item => Boolean(item))
    .slice(0, MAX_ITEMS);

  return (
    <Card className="h-full">
      <CardHeader>
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <CircleAlert className="size-4" />
          </div>
          <CardTitle className="text-lg">{t("title")}</CardTitle>
        </div>
        <CardAction>
          <Link href="/orders" className="text-xs font-medium text-primary hover:underline">{t("viewAll")}</Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <div className="flex items-center gap-2.5 py-2 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 text-success" />
            {t("caughtUp")}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {items.map((item) => (
              <Link key={item.href + item.title} href={item.href} className="flex items-center gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-muted/50">
                <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${item.tone}`}>
                  <item.icon className="size-4" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium">{item.title}</span>
                  {item.detail && <span className="truncate text-xs text-muted-foreground">{item.detail}</span>}
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
