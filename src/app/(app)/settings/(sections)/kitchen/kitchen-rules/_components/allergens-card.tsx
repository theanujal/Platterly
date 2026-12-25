"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Wheat } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toaster";
import { PanelHeader, SettingsPanel } from "../../../../_components/settings-ui";
import { setAllergensAction } from "../actions";

/** India only (W6b): abroad allergens are always on, so there is nothing to switch. */
export function AllergensCard({ enabled, canEdit }: { enabled: boolean; canEdit: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function change(next: boolean) {
    startTransition(async () => {
      const result = await setAllergensAction(next);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(next ? "Allergens and diets switched on." : "Allergens and diets switched off.");
      router.refresh();
    });
  }

  return (
    <SettingsPanel>
      <PanelHeader icon={Wheat} title="Allergens and Diets" description="Optional. For kitchens that record what their food contains." />
      <label htmlFor="track-allergens" className="flex items-start gap-3">
        <Switch id="track-allergens" checked={enabled} disabled={!canEdit || pending} onCheckedChange={(checked) => change(checked === true)} />
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">Track allergens and diets</span>
          <span className="text-xs text-muted-foreground">Adds allergens to your inventory items, dishes and add-ons. Switching it off hides them and deletes nothing.</span>
        </span>
      </label>
    </SettingsPanel>
  );
}
