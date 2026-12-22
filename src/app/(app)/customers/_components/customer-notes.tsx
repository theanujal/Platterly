"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useLocale, useTimeZone, useTranslations } from "next-intl";
import { DEFAULT_TIME_ZONE } from "@/lib/time/timezone";
import type { Locale } from "@platterly/messages";
import { formatCustomerWhen } from "../customer-format";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { addCustomerNoteAction, deleteCustomerNoteAction, updateCustomerNoteAction, type ActionResult } from "../actions";

export interface NoteRow {
  id: string;
  body: string;
  authorName: string;
  /** ISO string, so the row can cross the server/client line. */
  createdAt: string;
  updatedAt: string;
}

/**
 * The profile page's Notes: dated entries, newest first, each with its author, and an "Add Note" box (AJ, 2026-09-30).
 * Anyone who can edit customers can add, edit and delete; everyone else only reads. `limit` shows the latest few in the
 * sidebar card, the Notes tab shows them all.
 */
export function CustomerNotes({ customerId, notes, canEdit, idPrefix, limit }: { customerId: string; notes: NoteRow[]; canEdit: boolean; idPrefix: string; limit?: number }) {
  const router = useRouter();
  const t = useTranslations("customers.notes");
  const tCommon = useTranslations("common");
  const locale = useLocale() as Locale;
  const timeZone = useTimeZone() ?? DEFAULT_TIME_ZONE;
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = limit ? notes.slice(0, limit) : notes;

  async function run(key: string, task: () => Promise<ActionResult>, after?: () => void) {
    setPending(key);
    setError(null);
    const result = await task();
    setPending(null);
    if (!result.ok) return setError(result.error);
    after?.();
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      {canEdit && (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${idPrefix}-note-new`} className="sr-only">
            {t("newNote")}
          </Label>
          <Textarea id={`${idPrefix}-note-new`} value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} maxLength={2000} placeholder={t("placeholder")} />
          <div className="flex justify-end">
            <Button type="button" size="md" disabled={pending !== null || draft.trim() === ""} onClick={() => run("add", () => addCustomerNoteAction(customerId, draft), () => setDraft(""))}>
              <Plus />
              {pending === "add" ? t("adding") : t("add")}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {shown.length === 0 && <p className="text-sm text-muted-foreground">{t("empty")}</p>}
      <ul className="flex flex-col gap-3" data-testid={`${idPrefix}-notes-list`}>
        {shown.map((note) => (
          <li key={note.id} className="flex flex-col gap-1.5 rounded-lg border border-border p-3" data-testid="customer-note">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{note.authorName}</span> · {formatCustomerWhen(new Date(note.createdAt), locale, timeZone)}
                {note.updatedAt !== note.createdAt && new Date(note.updatedAt).getTime() - new Date(note.createdAt).getTime() > 1000 && ` · ${t("edited")}`}
              </span>
              {canEdit && editingId !== note.id && (
                <span className="flex shrink-0 gap-1">
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={t("edit")} onClick={() => { setEditingId(note.id); setEditDraft(note.body); }}>
                    <Pencil />
                  </Button>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={t("delete")} disabled={pending !== null} onClick={() => setDeletingId(note.id)}>
                    <Trash2 />
                  </Button>
                </span>
              )}
            </div>
            {editingId === note.id ? (
              <div className="flex flex-col gap-2">
                <Textarea aria-label={t("edit")} value={editDraft} onChange={(e) => setEditDraft(e.target.value)} rows={3} maxLength={2000} />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" size="md" onClick={() => setEditingId(null)}>
                    {tCommon("cancel")}
                  </Button>
                  <Button type="button" size="md" disabled={pending !== null || editDraft.trim() === ""} onClick={() => run(`edit-${note.id}`, () => updateCustomerNoteAction(customerId, note.id, editDraft), () => setEditingId(null))}>
                    {pending === `edit-${note.id}` ? tCommon("saving") : t("save")}
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm whitespace-pre-line">{note.body}</p>
            )}
          </li>
        ))}
      </ul>
      {limit && notes.length > limit && <p className="text-xs text-muted-foreground">{t("latestOf", { limit: String(limit), total: String(notes.length) })}</p>}
      <ConfirmDialog
        open={deletingId !== null}
        onOpenChange={(open) => !open && setDeletingId(null)}
        title={t("deleteTitle")}
        description={t("deleteBody")}
        pending={pending !== null}
        onConfirm={async () => {
          const id = deletingId;
          if (id) await run(`del-${id}`, () => deleteCustomerNoteAction(customerId, id));
          setDeletingId(null);
        }}
      />
    </div>
  );
}
