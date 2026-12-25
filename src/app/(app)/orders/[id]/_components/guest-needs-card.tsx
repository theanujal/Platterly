"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { GuestNeedsFields } from "@/components/allergens/guest-needs-fields";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAllergens } from "@/lib/allergens/use-allergens";
import { needsField, type NeedRow } from "@/modules/allergens/need-state";
import { setGuestNeedsAction } from "../../actions";

/** The guests' needs of an existing order, with their own save: they stay open while the order is locked, because late allergy news still has to reach the kitchen. */
export function GuestNeedsCard({ orderId, initial, changed, readOnly }: { orderId: string; initial: NeedRow[]; changed: string | null; readOnly: boolean }) {
  const t = useTranslations("allergens.needs");
  const router = useRouter();
  const offered = useAllergens();
  const [rows, setRows] = useState(initial);
  const [savedField, setSavedField] = useState(needsField(initial));
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  if (!offered) return null;

  async function save() {
    setState("saving");
    setError(null);
    const field = needsField(rows);
    const result = await setGuestNeedsAction(orderId, field);
    setState(result.ok ? "saved" : "idle");
    if (!result.ok) return setError(result.error);
    setSavedField(field);
    router.refresh();
  }

  return (
    <Card className="gap-4 px-5 [--card-spacing:--spacing(5)]" data-testid="guest-needs-card">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <TriangleAlert className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">{t("title")}</h2>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {state === "saving" ? t("saving") : state === "saved" ? t("saved") : changed && t("changed", { when: changed })}
          </p>
        </div>
      </div>
      <GuestNeedsFields
        offered={offered}
        rows={rows}
        disabled={readOnly}
        onChange={(next) => {
          setRows(next);
          setState("idle");
        }}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!readOnly && (
        <Button type="button" className="self-end" disabled={state === "saving" || needsField(rows) === savedField} onClick={() => void save()}>
          {t("save")}
        </Button>
      )}
    </Card>
  );
}
