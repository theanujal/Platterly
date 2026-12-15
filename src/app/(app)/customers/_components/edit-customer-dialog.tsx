"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Info, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDrawer } from "@/components/catalog/form-drawer";
import { CustomerForm, type CustomerFormValues } from "./customer-form";
import { updateCustomerAction } from "../actions";

interface EditCustomerDialogProps {
  customerId: string;
  name: string;
  initialValues: CustomerFormValues;
  /** "header" = the page-level outline square used in the profile header; default is the small ghost pencil. */
  triggerStyle?: "ghost" | "header";
}

export function EditCustomerDialog({ customerId, name, initialValues, triggerStyle = "ghost" }: EditCustomerDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const t = useTranslations("customers.edit");

  return (
    <>
      <Button
        type="button"
        variant={triggerStyle === "header" ? "outline" : "ghost"}
        size={triggerStyle === "header" ? "icon" : "icon-sm"}
        aria-label={t("button", { name })}
        onClick={() => setOpen(true)}
      >
        <Pencil className="size-4" />
      </Button>
      <FormDrawer open={open} onOpenChange={setOpen} title={t("title")}>
        <CustomerForm
          hideNotes
          requireChange
          initialValues={initialValues}
          submitLabel={t("submit")}
          notice={
            <p role="note" className="flex items-start gap-2 rounded-lg bg-info/10 p-3 text-sm text-info">
              <Info className="mt-0.5 size-4 shrink-0" />
              <span>{t("notice", { name })}</span>
            </p>
          }
          onSubmit={(formData) => updateCustomerAction(customerId, formData)}
          onCancel={() => setOpen(false)}
          onSuccess={() => {
            setOpen(false);
            router.refresh();
          }}
        />
      </FormDrawer>
    </>
  );
}
