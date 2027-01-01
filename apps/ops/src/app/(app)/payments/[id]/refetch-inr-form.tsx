"use client";

import { useFormAction } from "@/lib/use-form-action";
import { Button } from "@/components/ui";
import { refetchInrAction } from "../actions";

/** A foreign payment with no rupee amount yet (W10): staff ask Razorpay again. */
export function RefetchInrForm({ paymentId }: { paymentId: string }) {
  const { state, onSubmit, pending } = useFormAction(refetchInrAction, {});
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-3" aria-label="Fetch rupee amount">
      <input type="hidden" name="paymentId" value={paymentId} />
      <Button type="submit" variant="outline" size="md" disabled={pending}>{pending ? "Asking Razorpay…" : "Fetch rupee amount again"}</Button>
      {state.missing ? <p role="status" className="text-sm text-muted-foreground">Razorpay still has no rupee amount for this payment. Try again later.</p> : null}
      {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
    </form>
  );
}
