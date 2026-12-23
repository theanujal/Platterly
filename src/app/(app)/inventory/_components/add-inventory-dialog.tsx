"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AddDrawer } from "@/components/catalog/form-drawer";
import { InventoryForm } from "./inventory-form";
import { createInventoryItemAction } from "../actions";

export function AddInventoryDialog({ variant = "button", suppliers, locations }: { variant?: "button" | "tile"; suppliers: { id: string; name: string }[]; locations?: { id: string; name: string }[] | null }) {
  const router = useRouter();
  const t = useTranslations("inventory.add");

  return (
    <AddDrawer variant={variant} buttonLabel={t("button")} tileLabel={t("tile")} tileDescription={t("tileDescription")} title={t("title")}>
      {(close) => (
        <InventoryForm
          creating
          suppliers={suppliers}
          locations={locations}
          submitLabel={t("submit")}
          onSubmit={createInventoryItemAction}
          onCancel={close}
          onSuccess={() => {
            close();
            router.refresh();
          }}
        />
      )}
    </AddDrawer>
  );
}
