"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DrawerForm, FormDrawer, useIsDirty } from "@/components/catalog/form-drawer";
import { useMoney } from "@/lib/money/use-money";
import { deleteSupplierPaymentAction, recordSupplierPaymentAction } from "../../purchasing/actions";
import { useKitchenToday } from "@/lib/time/use-kitchen-today";

const METHODS: Record<string, string> = { NONE: "Not specified", UPI: "UPI", CARD: "Card", NET_BANKING: "Net Banking", CASH: "Cash", BANK_TRANSFER: "Bank Transfer" };

export interface PaymentRow {
  id: string;
  amount: number;
  paidAt: string;
  method: string | null;
  note: string | null;
}

/** What has been paid to this supplier, with a form to record another and (for those who may) remove a mistake. */
export function SupplierPayments({ supplierId, payments, canRecord, canDelete }: { supplierId: string; payments: PaymentRow[]; canRecord: boolean; canDelete: boolean }) {
  const router = useRouter();
  const { money } = useMoney();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  async function remove(id: string) {
    setRemoving(true);
    setError(null);
    const result = await deleteSupplierPaymentAction(supplierId, id);
    setRemoving(false);
    setDeletingId(null);
    if (!result.ok) setError(result.error);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      {canRecord && (
        <Button className="self-start" onClick={() => setOpen(true)}>
          <Plus /> Record payment
        </Button>
      )}
      {payments.length === 0 ? (
        <p className="text-sm text-muted-foreground">No payments recorded yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Method</TableHead>
              <TableHead>Note</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              {canDelete && <TableHead className="w-12" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {payments.map((p) => (
              <TableRow key={p.id}>
                <TableCell>{new Date(p.paidAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</TableCell>
                <TableCell>{p.method ? (METHODS[p.method] ?? p.method) : "—"}</TableCell>
                <TableCell>{p.note ?? "—"}</TableCell>
                <TableCell className="text-right font-medium">{money(p.amount)}</TableCell>
                {canDelete && (
                  <TableCell>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Delete payment" onClick={() => setDeletingId(p.id)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={deletingId !== null}
        onOpenChange={(next) => !next && setDeletingId(null)}
        title="Delete this payment?"
        description="It is removed from this supplier's history and the amount you owe them goes back up."
        pending={removing}
        onConfirm={() => (deletingId ? remove(deletingId) : undefined)}
      />
      <FormDrawer open={open} onOpenChange={setOpen} title="Record payment" description="Money paid to this supplier. It reduces what you owe them.">
        <RecordPaymentForm supplierId={supplierId} onClose={() => setOpen(false)} />
      </FormDrawer>
    </div>
  );
}

// The form lives inside the drawer so its state starts fresh every time the drawer opens (and a discard really discards).
function RecordPaymentForm({ supplierId, onClose }: { supplierId: string; onClose: () => void }) {
  const router = useRouter();
  const { symbol } = useMoney();
  const kitchenToday = useKitchenToday();
  const [amount, setAmount] = useState("");
  const [paidAt, setPaidAt] = useState(kitchenToday);
  const [method, setMethod] = useState("NONE");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const dirty = useIsDirty({ amount, paidAt, method, note });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const result = await recordSupplierPaymentAction(supplierId, { amount: Number.parseFloat(amount), paidAt, method, note });
    setPending(false);
    if (!result.ok) return setError(result.error);
    onClose();
    router.refresh();
  }

  return (
    <DrawerForm dirty={dirty} onSubmit={submit} error={error} pending={pending} submitLabel="Save payment" onCancel={onClose}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sp-amount">Amount ({symbol})</Label>
            <Input id="sp-amount" type="number" min="0" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sp-date">Date paid</Label>
            <Input id="sp-date" type="date" required value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sp-method">Method</Label>
            <Select items={METHODS} value={method} onValueChange={(v) => setMethod(v ?? "NONE")}>
              <SelectTrigger id="sp-method" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(METHODS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sp-note">Note</Label>
            <Textarea id="sp-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
    </DrawerForm>
  );
}
