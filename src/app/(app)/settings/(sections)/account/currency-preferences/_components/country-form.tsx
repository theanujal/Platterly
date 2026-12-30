"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useStopEditing } from "../../../../_components/editable-panel";
import { FormFooter } from "../../../../_components/settings-ui";
import { updateCountryAction } from "../actions";
import { toast } from "@/components/ui/toaster";

export function CountryForm({ initialValue, options }: { initialValue: string; options: { value: string; label: string }[] }) {
  const router = useRouter();
  const stopEditing = useStopEditing();
  const [country, setCountry] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const formData = new FormData();
    formData.set("country", country);
    const result = await updateCountryAction(formData);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success("Country saved.");
    router.refresh();
    stopEditing();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="country">Country</Label>
        <Select items={Object.fromEntries(options.map((o) => [o.value, o.label]))} value={country} onValueChange={(value) => setCountry(value as string)}>
          <SelectTrigger id="country" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-sm text-muted-foreground">Changing it also sets the currency, the time zone and the units to the new country&apos;s.</p>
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
