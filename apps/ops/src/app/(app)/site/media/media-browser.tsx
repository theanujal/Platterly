"use client";

/* eslint-disable @next/next/no-img-element -- library uploads are plain files Ops serves at /uploads */
import { useState } from "react";
import { Button, Empty, Table, inputClass } from "@/components/ui";
import { deleteMediaAction } from "../actions";
import { AltForm } from "../forms";

export interface MediaRow {
  id: string;
  name: string;
  originalName: string;
  alt: string;
  bytes: number;
  usage: string[];
}

const size = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

function DeleteButton({ row }: { row: MediaRow }) {
  return (
    <form action={deleteMediaAction}>
      <input type="hidden" name="name" value={row.name} />
      <button type="submit" disabled={row.usage.length > 0} aria-label={`Delete ${row.originalName}`} className="text-sm text-destructive hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline" title={row.usage.length > 0 ? "Remove it from the pages that use it first" : undefined}>Delete</button>
    </form>
  );
}

const usedBy = (row: MediaRow) => (row.usage.length === 0 ? "Not used anywhere yet." : `Used by ${row.usage.join(", ")}`);

/**
 * The picture library: search by file name, alt text or where a picture is used; show only pictures with no alt text (the site
 * and search engines read it); and switch between cards and a compact list.
 */
export function MediaBrowser({ media }: { media: MediaRow[] }) {
  const [query, setQuery] = useState("");
  const [missingOnly, setMissingOnly] = useState(false);
  const [view, setView] = useState<"grid" | "list">("grid");
  const missing = media.filter((m) => !m.alt.trim()).length;
  const q = query.trim().toLowerCase();
  const shown = media.filter((m) => (!missingOnly || !m.alt.trim()) && (!q || `${m.originalName} ${m.name} ${m.alt} ${m.usage.join(" ")}`.toLowerCase().includes(q)));
  if (media.length === 0) return <Empty>No pictures yet.</Empty>;
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <input type="search" aria-label="Search pictures" placeholder="Search by file name, alt text or where it is used" value={query} onChange={(e) => setQuery(e.target.value)} className={`${inputClass} max-w-md`} />
        <Button type="button" variant="outline" size="md" aria-pressed={missingOnly} onClick={() => setMissingOnly((v) => !v)} className={missingOnly ? "border-primary bg-primary/10" : ""}>Missing alt text ({missing})</Button>
        <div role="group" aria-label="View" className="ml-auto flex gap-1">
          <Button type="button" variant="outline" size="md" aria-pressed={view === "grid"} onClick={() => setView("grid")} className={view === "grid" ? "border-primary bg-primary/10" : ""}>Grid</Button>
          <Button type="button" variant="outline" size="md" aria-pressed={view === "list"} onClick={() => setView("list")} className={view === "list" ? "border-primary bg-primary/10" : ""}>List</Button>
        </div>
      </div>
      <p className="text-sm text-muted-foreground" aria-live="polite">{shown.length} of {media.length} pictures</p>
      {shown.length === 0 ? <Empty>No picture matches.</Empty> : view === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-5">
          {shown.map((m) => (
            <section key={m.id} className="flex flex-col overflow-hidden rounded-[14px] bg-card shadow-[0_0_0_1px_rgba(17,24,39,0.1)]">
              <div className="aspect-video bg-muted"><img src={`/uploads/${m.name}`} alt={m.alt || m.originalName} className="size-full object-cover" loading="lazy" /></div>
              <div className="flex flex-1 flex-col gap-3 p-4">
                <div className="min-w-0"><p className="truncate text-sm font-semibold" title={m.originalName}>{m.originalName}</p><p className="font-mono text-xs text-muted-foreground">/uploads/{m.name}</p><p className="text-xs text-muted-foreground">{size(m.bytes)}</p></div>
                <AltForm name={m.name} alt={m.alt} />
                <p className="text-xs text-muted-foreground">{usedBy(m)}</p>
                <div className="mt-auto"><DeleteButton row={m} /></div>
              </div>
            </section>
          ))}
        </div>
      ) : (
        <Table head={["Picture", "Name", "Alt text", "Size", "Used by", "Delete"]}>
          {shown.map((m) => (
            <tr key={m.id}>
              <td><img src={`/uploads/${m.name}`} alt={m.alt || m.originalName} className="size-12 rounded-lg bg-muted object-cover" loading="lazy" /></td>
              <td className="max-w-56"><p className="truncate font-medium" title={m.originalName}>{m.originalName}</p><p className="truncate font-mono text-xs text-muted-foreground">/uploads/{m.name}</p></td>
              <td className="min-w-72"><AltForm name={m.name} alt={m.alt} /></td>
              <td className="whitespace-nowrap text-muted-foreground">{size(m.bytes)}</td>
              <td className="max-w-56 text-xs text-muted-foreground">{usedBy(m)}</td>
              <td><DeleteButton row={m} /></td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
