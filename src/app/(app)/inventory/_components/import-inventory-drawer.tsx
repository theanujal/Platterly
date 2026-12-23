"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDrawer, DrawerForm } from "@/components/catalog/form-drawer";
import { FileDropzone } from "@/components/ui/file-dropzone";
import { importInventoryItemsAction, type BulkActionResult } from "../actions";
import { BulkResult } from "./bulk-result";

function TemplateLinks() {
  const t = useTranslations("inventory.import");
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" render={<a href="/inventory/template?format=xlsx" download />} nativeButton={false}>
        <Download /> {t("excel")}
      </Button>
      <Button variant="outline" size="sm" render={<a href="/inventory/template?format=csv" download />} nativeButton={false}>
        <Download /> {t("csv")}
      </Button>
    </div>
  );
}

export function ImportInventoryDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Extract<BulkActionResult, { ok: true }> | null>(null);
  const t = useTranslations("inventory.import");

  function handleClose() {
    setFile(null);
    setError(null);
    setResult(null);
    onClose();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (result) return handleClose();
    if (!file) return setError(t("chooseFile"));
    setPending(true);
    setError(null);
    const formData = new FormData();
    formData.set("file", file);
    const outcome = await importInventoryItemsAction(formData);
    setPending(false);
    if (!outcome.ok) return setError(outcome.error);
    setResult(outcome);
    router.refresh();
  }

  return (
    <FormDrawer open={open} onOpenChange={(o) => !o && handleClose()} title={t("title")} description={t("description")} size="md">
      <DrawerForm dirty={file !== null && !result} onSubmit={submit} error={error} pending={pending} submitLabel={result ? t("done") : t("submit")} onCancel={handleClose}>
        <div className="flex flex-col gap-2">
          {/* The column names are the template file's own headers, so the drafts keep them in English. */}
          <p className="text-sm text-muted-foreground">{t.rich("columns", { strong: (chunks) => <strong>{chunks}</strong> })}</p>
          <TemplateLinks />
        </div>
        {result ? (
          <BulkResult result={result} />
        ) : (
          <>
            <FileDropzone accept=".xlsx,.csv" caption={t("caption")} onFilesSelect={(files) => setFile(files[0] ?? null)} />
            {file && (
              <p className="flex items-center gap-2 text-sm">
                <FileSpreadsheet className="size-4 text-muted-foreground" /> {file.name}
              </p>
            )}
          </>
        )}
      </DrawerForm>
    </FormDrawer>
  );
}
