"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useStopEditing } from "../../../../_components/editable-panel";
import { FormFooter } from "../../../../_components/settings-ui";
import { updateMeasurementSystemAction } from "../actions";
import { MEASUREMENT_OPTIONS, type MeasurementSystem } from "../types";
import { toast } from "@/components/ui/toaster";

export function MeasurementForm({ initialValue }: { initialValue: MeasurementSystem }) {
  const router = useRouter();
  const stopEditing = useStopEditing();
  const [system, setSystem] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const formData = new FormData();
    formData.set("measurementSystem", system);
    const result = await updateMeasurementSystemAction(formData);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success("Measurement system saved.");
    router.refresh();
    stopEditing();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="measurementSystem">Units</Label>
        <Select items={Object.fromEntries(MEASUREMENT_OPTIONS.map((o) => [o.value, o.label]))} value={system} onValueChange={(value) => setSystem(value as MeasurementSystem)}>
          <SelectTrigger id="measurementSystem" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MEASUREMENT_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <FormFooter error={error}>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save Changes"}
        </Button>
        <Button type="button" variant="outline" onClick={stopEditing}>
          Cancel
        </Button>
      </FormFooter>
    </form>
  );
}
