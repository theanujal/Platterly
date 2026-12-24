"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Layers, PackagePlus } from "lucide-react";
import { CatalogCardMenu } from "@/components/catalog/catalog-card-menu";
import { EditInventoryDialog } from "./edit-inventory-dialog";
import { BatchesDrawer } from "./batches-drawer";
import { StockTransactionDialog } from "./stock-transaction-dialog";
import type { InventoryFormValues } from "./inventory-form";
import { deleteInventoryItemAction } from "../actions";

interface InventoryCardActionsProps {
  itemId: string;
  name: string;
  unit: string;
  currentStock: number;
  initialValues: InventoryFormValues;
  unitLocked?: boolean;
  suppliers: { id: string; name: string }[];
  locations?: { id: string; name: string }[] | null;
  variant?: "overlay" | "plain";
  canEdit?: boolean;
}

/** 3-dot menu on an inventory card, or the Stock / Edit / Delete icons on a list row. Stock and Edit open drawers. */
export function InventoryCardActions({ itemId, name, unit, currentStock, initialValues, unitLocked, suppliers, locations, variant, canEdit = true }: InventoryCardActionsProps) {
  const [editOpen, setEditOpen] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);
  const [batchesOpen, setBatchesOpen] = useState(false);
  const t = useTranslations("inventory");
  const tCommon = useTranslations("common");

  return (
    <>
      <CatalogCardMenu
        name={name}
        entityLabel={t("row.entity")}
        variant={variant}
        extraActions={[
          { label: t("row.stock"), ariaLabel: t("row.stockFor", { name }), icon: PackagePlus, onClick: () => setStockOpen(true) },
          { label: t("row.batches"), ariaLabel: t("row.batchesFor", { name }), icon: Layers, onClick: () => setBatchesOpen(true) },
        ]}
        labels={{
          edit: t("menu.edit"),
          editName: (n) => t("menu.editName", { name: n }),
          editEntity: (entity) => t("menu.editEntity", { entity }),
          delete: t("menu.delete"),
          deleteName: (n) => t("menu.deleteName", { name: n }),
          actionsFor: (n) => t("menu.actionsFor", { name: n }),
          deleteTitle: (n) => t("menu.deleteTitle", { name: n }),
          cancel: tCommon("cancel"),
          deleting: t("menu.deleting"),
          ok: t("menu.ok"),
          failed: t("menu.failed"),
        }}
        onEdit={() => setEditOpen(true)}
        onDelete={() => deleteInventoryItemAction(itemId)}
        deleteDescription={t("row.deleteDescription")}
      />
      <StockTransactionDialog open={stockOpen} onOpenChange={setStockOpen} itemId={itemId} name={name} unit={unit} currentStock={currentStock} tracksExpiry={initialValues.tracksExpiry} />
      <BatchesDrawer open={batchesOpen} onOpenChange={setBatchesOpen} itemId={itemId} name={name} unit={unit} canEdit={canEdit} />
      <EditInventoryDialog open={editOpen} onOpenChange={setEditOpen} itemId={itemId} initialValues={initialValues} unitLocked={unitLocked} suppliers={suppliers} locations={locations} />
    </>
  );
}
