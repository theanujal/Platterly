"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toaster";
import { setAutoInvoiceAction, type ActionResult } from "../actions";

/** A save button + status line shared by the panels. */
export function useSave(onFail?: () => void) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  async function run(task: () => Promise<ActionResult>, success: string) {
    setPending(true);
    setMessage(null);
    const result = await task();
    setPending(false);
    // Success is announced by the toast; only a failure stays on the page, next to the form it belongs to.
    setMessage(result.ok ? null : { ok: false, text: result.error });
    if (result.ok) toast.success(result.message ?? success);
    if (result.ok) router.refresh();
    else onFail?.();
  }
  return { pending, message, run };
}

export function Status({ message }: { message: { ok: boolean; text: string } | null }) {
  if (!message) return null;
  return (
    <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-sm text-success" : "text-sm text-destructive"}>
      {message.text}
    </p>
  );
}

/** Shown at the end of the GST panel (India) and the tax panel (abroad). */
export function AutoInvoiceSwitch({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [auto, setAuto] = useState(enabled);
  const [autoError, setAutoError] = useState<string | null>(null);

  async function changeAuto(next: boolean) {
    setAutoError(null);
    setAuto(next);
    const result = await setAutoInvoiceAction(next);
    if (!result.ok) {
      setAuto(!next);
      setAutoError(result.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-1.5 border-t border-border pt-5">
      <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/60 p-3">
        <div>
          <Label htmlFor="auto-invoice" className="text-sm font-medium">Create the invoice automatically</Label>
          <p className="text-xs text-muted-foreground">When an order is sent to the kitchen, its invoice is created as a draft. You still press Send Invoice.</p>
        </div>
        <Switch id="auto-invoice" checked={auto} onCheckedChange={changeAuto} aria-label="Create the invoice automatically" />
      </div>
      {autoError && (
        <p role="alert" className="text-xs text-destructive">
          {autoError}
        </p>
      )}
    </div>
  );
}
