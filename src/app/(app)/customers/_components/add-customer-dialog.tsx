"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AddDrawer } from "@/components/catalog/form-drawer";
import { CustomerForm } from "./customer-form";
import { createCustomerAction } from "../actions";

export function AddCustomerDialog({ variant = "button" }: { variant?: "button" | "tile" }) {
  const router = useRouter();
  const t = useTranslations("customers.add");

  return (
    <AddDrawer variant={variant} buttonLabel={t("button")} tileLabel={t("tile")} tileDescription={t("tileDescription")} title={t("title")}>
      {(close) => (
        <CustomerForm
          submitLabel={t("submit")}
          onSubmit={createCustomerAction}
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
