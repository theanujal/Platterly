"use client";

import { useState } from "react";
import { User, Mail } from "lucide-react";
import { IconInput } from "@/components/ui/icon-input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DrawerForm, useIsDirty } from "@/components/catalog/form-drawer";
import { useTranslations } from "next-intl";
import type { ActionResult } from "../actions";

/** The order the Lead Source list shows; the words come from the `leadSource` catalog. */
const LEAD_SOURCES = ["STOREFRONT", "MANUAL_ENTRY", "REFERRAL", "WEBSITE", "SOCIAL_MEDIA", "ADVERTISEMENT", "COLD_CALL", "NETWORKING", "OTHER"] as const;

export interface CustomerFormValues {
  name: string;
  phone: string;
  email: string;
  notes: string;
  isActive: boolean;
  isEnquiry: boolean;
  leadSource: string;
}

export const EMPTY_CUSTOMER_VALUES: CustomerFormValues = {
  name: "",
  phone: "",
  email: "",
  notes: "",
  isActive: true,
  isEnquiry: false,
  leadSource: "MANUAL_ENTRY",
};

interface CustomerFormProps {
  initialValues?: Partial<CustomerFormValues>;
  onSubmit: (formData: FormData) => Promise<ActionResult>;
  onSuccess: () => void;
  submitLabel: string;
  onCancel: () => void;
  /** Shown above the fields, e.g. the edit popup's "changes apply everywhere" note. */
  notice?: React.ReactNode;
  /** Notes are dated entries on the profile page; this field only starts the first one, so editing hides it. */
  hideNotes?: boolean;
  /** An edit form: Save stays off until something changed (see DrawerForm). */
  requireChange?: boolean;
}

export function CustomerForm({ initialValues, onSubmit, onSuccess, submitLabel, onCancel, notice, hideNotes, requireChange }: CustomerFormProps) {
  const t = useTranslations("customers.form");
  const tSource = useTranslations("leadSource");
  const [values, setValues] = useState<CustomerFormValues>({ ...EMPTY_CUSTOMER_VALUES, ...initialValues });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const dirty = useIsDirty(values);

  function setField<K extends keyof CustomerFormValues>(key: K, value: CustomerFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);

    const formData = new FormData();
    formData.set("name", values.name);
    formData.set("phone", values.phone);
    formData.set("email", values.email);
    formData.set("isActive", String(values.isActive));
    formData.set("isEnquiry", String(values.isEnquiry));
    if (values.isEnquiry) {
      formData.set("leadSource", values.leadSource);
      formData.set("notes", values.notes);
    }

    const result = await onSubmit(formData);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSuccess();
  }

  return (
    <DrawerForm dirty={dirty}
      onSubmit={handleSubmit}
      error={error}
      pending={pending}
      submitLabel={submitLabel}
      requireChange={requireChange}
      onCancel={onCancel}
      active={{ id: "customer-active", checked: values.isActive, onChange: (checked) => setField("isActive", checked), onLabel: t("active"), offLabel: t("inactive") }}
      className="gap-4"
    >
      {notice}
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2 flex flex-col gap-1.5">
          <Label htmlFor="customer-name">{t("name")}</Label>
          <IconInput icon={User} id="customer-name" required value={values.name} onChange={(e) => setField("name", e.target.value)} />
        </div>
        <div className="col-span-2 flex flex-col gap-1.5">
          <Label htmlFor="customer-phone">{t("phone")}</Label>
          <PhoneInput id="customer-phone" required value={values.phone} onChange={(v) => setField("phone", v)} />
        </div>
        <div className="col-span-2 flex flex-col gap-1.5">
          <Label htmlFor="customer-email">{t("email")}</Label>
          <IconInput icon={Mail} id="customer-email" type="email" value={values.email} onChange={(e) => setField("email", e.target.value)} />
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-lg border border-border p-3">
        <Checkbox id="customer-is-enquiry" checked={values.isEnquiry} onCheckedChange={(checked) => setField("isEnquiry", checked === true)} />
        <Label htmlFor="customer-is-enquiry" className="cursor-pointer font-normal">
          {t("isEnquiry")}
        </Label>
      </div>

      {values.isEnquiry && (
        <div className="flex flex-col gap-4 border-t border-border pt-4">
          <p className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">{t("leadInformation")}</p>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="customer-lead-source">{t("leadSource")}</Label>
            <Select
              items={Object.fromEntries(LEAD_SOURCES.map((value) => [value, tSource(value)]))}
              value={values.leadSource}
              onValueChange={(v) => setField("leadSource", v ?? values.leadSource)}
            >
              <SelectTrigger id="customer-lead-source" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LEAD_SOURCES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {tSource(value)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {!hideNotes && <div className="flex flex-col gap-1.5">
            <Label htmlFor="customer-notes">{t("notes")}</Label>
            <Textarea
              id="customer-notes"
              placeholder={t("notesPlaceholder")}
              value={values.notes}
              onChange={(e) => setField("notes", e.target.value)}
            />
          </div>}
        </div>
      )}

    </DrawerForm>
  );
}
