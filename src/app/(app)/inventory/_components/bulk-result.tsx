"use client";

import { useTranslations } from "next-intl";
import type { BulkActionResult } from "../actions";

type Done = Extract<BulkActionResult, { ok: true }>;

/** What a bulk add did: how many were created, and which names were skipped or failed (with why; the reasons stay as the server wrote them, decision 2). */
export function BulkResult({ result }: { result: Done }) {
  const t = useTranslations("inventory.result");
  const problems = [
    ...result.skipped.map((s) => `${s.name}: ${s.reason}`),
    ...result.failed.map((f) => `${f.name}: ${f.reason}`),
    ...(result.invalidRows ?? []).map((r) => (r.name ? t("rowNamed", { row: r.row, name: r.name, reason: r.reason }) : t("row", { row: r.row, reason: r.reason }))),
  ];
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-4 text-sm" role="status">
      <p className="font-medium">{t("summary", { created: result.created, skipped: result.skipped.length, failed: result.failed.length + (result.invalidRows?.length ?? 0) })}</p>
      {result.created > 0 && <p className="text-muted-foreground">{t("hint")}</p>}
      {problems.length > 0 && (
        <ul className="max-h-48 list-disc overflow-y-auto pl-5 text-muted-foreground">
          {problems.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
