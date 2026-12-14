"use client";

/* eslint-disable @next/next/no-img-element -- library uploads are plain files Ops serves at /uploads */
import { useState } from "react";
import { Button, inputClass } from "@/components/ui";

/** A library picture as a picker shows it: `label` is what people read (its description or file name); `search` adds words to match. */
export interface PickerPicture {
  name: string;
  label: string;
  search?: string;
}

/**
 * The picture library as a picker: search by file name or description, then pick from thumbnails (a long dropdown of names stops
 * working once the library is large). With `name` the pick travels in a hidden form field; `onPick` hands it to the caller.
 * `value` makes the current pick the caller's; without it the picker keeps its own, starting at `initial`.
 */
export function PicturePicker({ library, value, initial = "", onPick, name, buttonLabel = "Choose from library", removable = false, disabled = false, floating = false }: {
  library: PickerPicture[];
  value?: string;
  initial?: string;
  onPick?: (name: string) => void;
  name?: string;
  buttonLabel?: string;
  removable?: boolean;
  disabled?: boolean;
  /** Opens over the page (a toolbar has no room for it to push things down). */
  floating?: boolean;
}) {
  const [own, setOwn] = useState(initial);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const picked = value ?? own;
  const current = library.find((p) => p.name === picked);
  const q = query.trim().toLowerCase();
  const shown = q ? library.filter((p) => `${p.name} ${p.label} ${p.search ?? ""}`.toLowerCase().includes(q)) : library;
  const pick = (next: string) => {
    setOwn(next);
    onPick?.(next);
    setOpen(false);
    setQuery("");
  };
  return (
    <div className={`grid gap-2 ${floating ? "relative" : ""}`}>
      {name ? <input type="hidden" name={name} value={picked} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        {current ? (
          <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <img src={`/uploads/${current.name}`} alt="" className="size-10 shrink-0 rounded-lg bg-muted object-cover" />
            <span className="truncate">{current.label || current.name}</span>
          </span>
        ) : null}
        <Button type="button" variant="outline" size="md" disabled={disabled || library.length === 0} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {library.length === 0 ? "The library is empty" : buttonLabel}
        </Button>
        {removable && picked ? <Button type="button" variant="outline" size="md" disabled={disabled} onClick={() => pick("")}>Remove</Button> : null}
      </div>
      {open ? (
        <div role="group" aria-label="Picture library" className={`grid gap-2 rounded-lg border border-border bg-card p-3 ${floating ? "absolute right-0 top-full z-20 mt-1 w-[26rem] max-w-[90vw] shadow-lg" : ""}`} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
          <input type="search" autoFocus aria-label="Search pictures" placeholder="Search by file name or description" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} className={inputClass} />
          <p className="text-xs text-muted-foreground">{shown.length} of {library.length} pictures</p>
          {shown.length === 0 ? <p className="text-sm text-muted-foreground">No picture matches &quot;{query.trim()}&quot;.</p> : (
            <ul className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
              {shown.map((p) => (
                <li key={p.name}>
                  <button type="button" onClick={() => pick(p.name)} aria-pressed={p.name === picked} title={p.label} className={`flex w-full flex-col gap-1 rounded-lg border p-1 text-left text-xs ${p.name === picked ? "border-primary bg-accent" : "border-border hover:bg-muted"}`}>
                    <img src={`/uploads/${p.name}`} alt="" loading="lazy" className="aspect-square w-full rounded bg-muted object-cover" />
                    <span className="truncate">{p.label || p.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
