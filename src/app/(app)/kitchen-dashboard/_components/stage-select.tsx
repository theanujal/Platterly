"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { setKitchenProductionStatusAction } from "../actions";
import { useTranslations } from "next-intl";
import type { KitchenProductionStatus } from "@/generated/prisma/enums";

// Same 5-tone legend as Badge's neutral/info/warning/success/danger
// variants (AJ, 2026-09-19). Colors only, not shape: the design system's
// own rule 1 reserves the pill (radius 9999px) for status badges and chips
// specifically — a Select is a control, not a badge, so it keeps Select's
// shared rounded-lg contract with Button/Input rather than borrowing the
// pill it merely LOOKS related to (fixed 2026-09-19, was rounded-full).
const STAGE_STYLE: Record<KitchenProductionStatus, string> = {
  PENDING: "bg-secondary text-secondary-foreground",
  IN_PREPARATION: "bg-tone-teal/10 text-tone-teal",
  READY: "bg-info/10 text-info",
  DELIVERED: "bg-success/10 text-success",
  CANCELLED: "bg-destructive/10 text-destructive",
};

// Cancelling an order is not the kitchen's call (AJ, 2026-09-30) — it is never offered here.
const STAGE_OPTIONS: KitchenProductionStatus[] = ["PENDING", "IN_PREPARATION", "READY", "DELIVERED"];

interface StageSelectProps {
  menuSelectionId: string;
  currentStage: KitchenProductionStatus;
}

export function StageSelect({ menuSelectionId, currentStage }: StageSelectProps) {
  const tKitchen = useTranslations("kitchenStage");
  const tControl = useTranslations("stageControl");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState(currentStage);

  function handleChange(value: string | null) {
    if (!value || value === stage) return;
    const next = value as KitchenProductionStatus;
    setError(null);
    const previous = stage;
    setStage(next);
    startTransition(async () => {
      const result = await setKitchenProductionStatusAction(menuSelectionId, next);
      if (!result.ok) {
        setStage(previous);
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <Select
        items={Object.fromEntries(STAGE_OPTIONS.map((option) => [option, tKitchen(option)]))}
        value={stage}
        onValueChange={handleChange}
        disabled={pending}
      >
        <SelectTrigger
          size="md"
          aria-label={tControl("stageSelect")}
          className={`border-transparent px-3 font-medium ${STAGE_STYLE[stage]}`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {STAGE_OPTIONS.map((option) => (
            <SelectItem key={option} value={option}>
              {tKitchen(option)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
