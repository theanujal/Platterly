import { useState } from "react";
import { MapPin, Hash, Globe } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PhoneInput } from "@/components/ui/phone-input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { checkPostcode, COUNTRIES_BY_CODE, postcodeWords } from "@platterly/contract/country";
import { useCountry } from "@/lib/country/use-country";
import { IconInput } from "../../../_components/icon-input";
import type { WizardState } from "../types";

interface ContactAddressStepProps {
  values: WizardState;
  setField: <K extends keyof WizardState>(key: K, value: WizardState[K]) => void;
}

// AJ's explicit ask (2026-09-16): every field here is now mandatory (see
// onboarding-wizard.tsx's canAdvanceFromStep2 for the matching gate, and
// actions.ts's completeOnboardingAction for the server-side check).
// India keeps today's free-text step ("ZIP code", no list); a kitchen abroad picks its region from its country's list and sees its own postcode label (W7).
export function ContactAddressStep({ values, setField }: ContactAddressStepProps) {
  const country = COUNTRIES_BY_CODE[useCountry()];
  const india = country.code === "IN";
  const list = !india && country.regions.list.length > 0;
  // Abroad a wrong postcode says why Continue stays off, once the box is left (India takes any postcode, as today).
  const [postcodeLeft, setPostcodeLeft] = useState(false);
  const postcodeError = !india && postcodeLeft && values.postalCode.trim() && !checkPostcode(country.code, values.postalCode) ? `Enter a valid ${postcodeWords(country.code)}.` : null;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="addressLine1" required>Street address</Label>
        <IconInput
          id="addressLine1"
          icon={MapPin}
          required
          value={values.addressLine1}
          onChange={(e) => setField("addressLine1", e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="contactPhone" required>Mobile number</Label>
        <PhoneInput id="contactPhone" required value={values.contactPhone} onChange={(value) => setField("contactPhone", value)} />
      </div>
      {/* Abroad the long region names and countries need the full width on a phone; India keeps its two columns. */}
      <div className={india ? "grid grid-cols-2 gap-4" : "grid grid-cols-1 gap-4 sm:grid-cols-2"}>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="city" required>City</Label>
          <Input id="city" className="h-10 rounded-lg" required value={values.city} onChange={(e) => setField("city", e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="state" required={india || country.regions.required}>{country.regions.label}</Label>
          {list ? (
            <SearchableSelect aria-label={country.regions.label} options={country.regions.list.map((r) => ({ value: r.name, label: r.name }))} value={values.state} onValueChange={(v) => setField("state", v)} placeholder={`Select ${country.regions.label.toLowerCase()}`} searchPlaceholder="Search…" />
          ) : (
            <Input id="state" className="h-10 rounded-lg" required={india || country.regions.required} value={values.state} onChange={(e) => setField("state", e.target.value)} />
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="postalCode" required>{india ? "ZIP code" : country.postcodeLabel}</Label>
          <IconInput
            id="postalCode"
            icon={Hash}
            required
            value={values.postalCode}
            onChange={(e) => setField("postalCode", e.target.value)}
            onBlur={() => setPostcodeLeft(true)}
            aria-invalid={postcodeError ? true : undefined}
            aria-describedby={postcodeError ? "postalCode-error" : undefined}
          />
          {postcodeError && <p id="postalCode-error" role="alert" className="text-xs text-destructive">{postcodeError}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="country" required>Country</Label>
          <IconInput id="country" icon={Globe} required value={values.country} onChange={(e) => setField("country", e.target.value)} />
        </div>
      </div>
    </div>
  );
}
