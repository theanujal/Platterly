"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FormDrawer } from "@/components/catalog/form-drawer";
import { InventoryForm, type InventoryFormValues } from "./inventory-form";
import { updateInventoryItemAction } from "../actions";

interface EditInventoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemId: string;
  initialValues: InventoryFormValues;
  unitLocked?: boolean;
  suppliers: { id: string; name: string }[];
  locations?: { id: string; name: string }[] | null;
}

export function EditInventoryDialog({ open, onOpenChange, itemId, initialValues, unitLocked, suppliers, locations }: EditInventoryDialogProps) {
  const router = useRouter();
  const t = useTranslations("inventory.edit");

  return (
    <FormDrawer open={open} onOpenChange={onOpenChange} title={t("title")}>
      <InventoryForm
        initialValues={initialValues}
        unitLocked={unitLocked}
        suppliers={suppliers}
        locations={locations}
        submitLabel={t("submit")}
        onSubmit={(formData) => updateInventoryItemAction(itemId, formData)}
        onCancel={() => onOpenChange(false)}
        onSuccess={() => {
          onOpenChange(false);
          router.refresh();
        }}
      />
    </FormDrawer>
  );
}
