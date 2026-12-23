"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Pencil, Plus, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { longDate, percent } from "@/modules/invoices/invoice-format";
import { useMoney } from "@/lib/money/use-money";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL, type Profitability } from "@/modules/expenses/profitability";
import { deleteExpenseAction } from "../../../profitability/actions";
import { ExpenseDialog, METHOD_LABEL, type ExpenseRowData } from "../../../expenses/_components/expense-dialog";
import { ExpenseFiles } from "../../../expenses/_components/expense-files";

function Tile({ label, value, tone, testId }: { label: string; value: string; tone?: "success" | "danger"; testId?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-muted p-4">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={`text-lg font-bold tabular-nums break-words ${tone === "success" ? "text-success" : tone === "danger" ? "text-destructive" : ""}`} data-testid={testId}>
        {value}
      </span>
    </div>
  );
}

/**
 * The Expenses tab on the order (AJ, 2026-10-03): what the event cost, the profit against the order
 * total (PRD §42), and the expense table with add / edit / delete.
 */
export function ExpensesCard({
  orderId,
  profitability,
  expenses,
  suppliers,
  inventoryUnknownQuantity = 0,
  canCreate,
  canEdit,
  canDelete,
}: {
  orderId: string;
  /** Null when the viewer lacks the profitability right: the revenue, margin and cost tiles are not drawn and none of those figures were sent. */
  profitability: Profitability | null;
  expenses: ExpenseRowData[];
  suppliers: { id: string; name: string }[];
  /** Stock sent to the order whose cost was never known, so the food cost leaves it out. */
  inventoryUnknownQuantity?: number;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
}) {
  const { money } = useMoney();
  const [dialog, setDialog] = useState<{ mode: "add" } | { mode: "edit"; row: ExpenseRowData } | null>(null);
  const [removing, setRemoving] = useState<ExpenseRowData | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const router = useRouter();
  const t = useTranslations("orders.expenses");
  const tCommon = useTranslations("common");
  const loss = profitability ? profitability.profit < 0 : false;

  async function confirmRemove() {
    if (!removing) return;
    const result = await deleteExpenseAction(orderId, removing.id);
    setRemoving(null);
    setNotice(result.ok ? t("deleted") : result.error);
    router.refresh();
  }

  return (
    <Card className="gap-5 px-5 [--card-spacing:--spacing(5)]" data-testid="expenses-card">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">{loss ? <TrendingDown className="size-5" /> : <TrendingUp className="size-5" />}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">{t("title")}</h2>
          <p className="text-xs text-muted-foreground">{t("description")}</p>
        </div>
        {canCreate && (
          <Button type="button" size="md" onClick={() => setDialog({ mode: "add" })}>
            <Plus />
            {t("add")}
          </Button>
        )}
      </div>

      {profitability && (
      <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Tile label={t("revenue")} value={money(profitability.revenue)} testId="profit-revenue" />
        <Tile label={t("totalCost")} value={money(profitability.totalCost)} testId="profit-cost" />
        <Tile label={loss ? t("loss") : t("profit")} value={money(profitability.profit)} tone={loss ? "danger" : "success"} testId="profit-profit" />
        <Tile label={t("margin")} value={percent(profitability.marginPercent)} testId="profit-margin" />
        <Tile label={t("foodCost")} value={percent(profitability.foodCostPercent)} testId="profit-food" />
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">{t("breakdown")}</h3>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm tabular-nums sm:grid-cols-3">
          {EXPENSE_CATEGORIES.map((c) => (
            <div key={c} className="flex justify-between gap-3">
              <dt className="text-muted-foreground">{EXPENSE_CATEGORY_LABEL[c]}</dt>
              <dd className="font-medium" data-testid={`breakdown-${c}`}>
                {money(profitability.byCategory[c])}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-muted-foreground" data-testid="food-from-inventory">
          {t("foodIncludes", { amount: money(profitability.inventoryFoodCost) })}
          {inventoryUnknownQuantity > 0 && t("unknownCost")}
        </p>
      </div>
      </>
      )}

      {notice && (
        <p role="status" className="rounded-lg border border-border px-3 py-2 text-sm">
          {notice}
        </p>
      )}

      {expenses.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.date")}</TableHead>
                <TableHead>{t("columns.category")}</TableHead>
                <TableHead>{t("columns.supplier")}</TableHead>
                <TableHead>{t("columns.method")}</TableHead>
                <TableHead>{t("columns.notes")}</TableHead>
                <TableHead>{t("columns.files")}</TableHead>
                <TableHead className="text-right">{t("columns.amount")}</TableHead>
                {(canEdit || canDelete) && <TableHead className="w-24" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {expenses.map((row) => (
                <TableRow key={row.id} data-testid="expense-row">
                  <TableCell className="whitespace-nowrap">{longDate(new Date(row.spentAt))}</TableCell>
                  <TableCell>{EXPENSE_CATEGORY_LABEL[row.category]}</TableCell>
                  <TableCell>{row.supplierName ?? "—"}</TableCell>
                  <TableCell>{row.paymentMethod ? (METHOD_LABEL[row.paymentMethod] ?? row.paymentMethod) : "—"}</TableCell>
                  <TableCell className="max-w-56 truncate text-muted-foreground">{row.notes ?? "—"}</TableCell>
                  <TableCell>
                    <ExpenseFiles attachments={row.attachments} />
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{money(row.amount)}</TableCell>
                  {(canEdit || canDelete) && (
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {canEdit && (
                          <Button type="button" variant="ghost" size="icon-sm" aria-label={t("editAria", { category: EXPENSE_CATEGORY_LABEL[row.category] })} onClick={() => setDialog({ mode: "edit", row })}>
                            <Pencil />
                          </Button>
                        )}
                        {canDelete && (
                          <Button type="button" variant="ghost" size="icon-sm" aria-label={t("deleteAria", { category: EXPENSE_CATEGORY_LABEL[row.category] })} onClick={() => setRemoving(row)}>
                            <Trash2 />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {dialog && <ExpenseDialog key={dialog.mode === "edit" ? dialog.row.id : "add"} orderId={orderId} suppliers={suppliers} state={dialog} onClose={() => setDialog(null)} onDone={(text) => setNotice(text)} />}

      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{removing ? t("confirmBody", { category: EXPENSE_CATEGORY_LABEL[removing.category], amount: money(removing.amount) }) : ""}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmRemove()}>{tCommon("delete")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

