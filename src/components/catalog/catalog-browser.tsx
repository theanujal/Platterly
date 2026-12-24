"use client";

import { Fragment, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Search, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMoney } from "@/lib/money/use-money";
import { ViewToggle } from "@/components/catalog/view-toggle";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableHeader, TableRow, TableHead } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;
type PageSizeOption = (typeof PAGE_SIZE_OPTIONS)[number];
const DEFAULT_PAGE_SIZE: PageSizeOption = 10;
const PAGE_SIZE_STORAGE_KEY = "platterly:rows-per-page";
function subscribePageSize(onChange: () => void) {
  window.addEventListener(PAGE_SIZE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(PAGE_SIZE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
function readSavedPageSize(): PageSizeOption | null {
  try {
    const saved = Number(window.localStorage.getItem(PAGE_SIZE_STORAGE_KEY));
    return isPageSizeOption(saved) ? saved : null;
  } catch {
    return null;
  }
}
const PAGE_SIZE_EVENT = "platterly:rows-per-page-changed";
const isPageSizeOption = (n: number): n is PageSizeOption => (PAGE_SIZE_OPTIONS as readonly number[]).includes(n);
import { Separator } from "@/components/ui/separator";

/**
 * Shared styling for every "Add New X" dashed-border tile across the catalog sections, so all 5 stay visually identical without copy-pasting the class string. A constant tinted fill (not just a plain dashed box), matching AJ's reference screenshot (2026-09-17).
 *
 * `h-full`, not a fixed `min-h` (AJ, 2026-09-19) — the grid's own default
 * `align-items: stretch` already sizes every row to its tallest data card;
 * this tile just fills that height rather than imposing its own, so it
 * tracks whatever the data cards' content determines instead of a
 * hardcoded floor that could mismatch a row of short or tall cards.
 *
 * `py-10` is padding, not height (AJ, 2026-09-19) — with zero data cards in
 * the grid there's no taller sibling for `h-full` to stretch against, so the
 * tile was collapsing to its bare content size with no breathing room at
 * all. Padding guarantees a comfortable minimum regardless of row height,
 * without reintroducing a fixed height: `justify-center` still absorbs any
 * extra space when a sibling row is taller than this padding alone would be.
 */
export const CATALOG_ADD_TILE_CLASSNAME =
  "flex h-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-primary/25 bg-accent/60 text-muted-foreground transition-colors hover:border-primary hover:bg-accent cursor-pointer py-10";

/** Icon-circle + title + description body for an "Add New X" tile — reused by every catalog page's tile trigger instead of each hand-rolling its own Plus-icon-and-label markup. */
export function CatalogAddTileContent({ label, description }: { label: string; description: string }) {
  return (
    <>
      <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Plus className="size-6" />
      </div>
      <div className="flex flex-col items-center gap-0.5 px-4 text-center">
        <span className="text-sm font-semibold text-foreground">{label}</span>
        <span className="text-xs text-muted-foreground">{description}</span>
      </div>
    </>
  );
}

export interface CatalogFilterOption {
  /** Matches a key in each entry's `filterValues`. */
  key: string;
  /** Shown as the "clear" option, e.g. "All Menu Types". */
  allLabel: string;
  options: { value: string; label: string }[];
  /** Tailwind width class for the trigger — defaults to a sensible auto width. */
  className?: string;
}

export interface CatalogSortOption {
  value: string;
  label: string;
  /** Matches a key in each entry's `sortValues`. */
  key: string;
  direction?: "asc" | "desc";
}

export interface CatalogEntry {
  id: string;
  /**
   * Present -> the whole card/row is Link-wrapped and navigates here (Events'
   * still-page-based flow). Absent -> no navigation at all; the card/row
   * itself isn't interactive, and any actions (edit/delete) live inside the
   * pre-rendered `card`/`listRow` JSX instead (2026-09-14 — Menu
   * Types/Categories/Items/Add-ons moved to popup-based edit, so there's no
   * detail page left to link to).
   */
  href?: string;
  /**
   * The grid `card` supplies its own link (a stretched `<Link>` inside it) and
   * has interactive controls of its own, so it can't be wrapped in the
   * `href` Link — an anchor can't contain a button. `href` still drives the
   * list-view row click.
   */
  cardOwnsLink?: boolean;
  searchText: string;
  /** Grid-mode card body — image/name/description/meta. */
  card: React.ReactNode;
  /** List-mode row cells (rendered inside a <TableRow>). */
  listRow: React.ReactNode;
  /**
   * Values checked against the active `filterOptions` selections, keyed by
   * each filter's `key`. A string[] is treated as multi-membership (e.g. an
   * item tagged with several categories) and matched via `.includes`; a
   * plain string is matched exactly.
   */
  filterValues?: Record<string, string | string[] | undefined>;
  /** Values read by the active `sortOptions` selection, keyed by each option's `key`. */
  sortValues?: Record<string, number | string>;
}

interface CatalogBrowserProps {
  entries: CatalogEntry[];
  /** Visible list-view column headings, in the same order as each entry's `listRow` cells. */
  columns: string[];
  /**
   * Pre-rendered "Add New X" grid tile (dashed border, matching
   * CATALOG_ADD_TILE_CLASSNAME) — a Dialog trigger for the 4 popup-based
   * entities, or a plain Link for Events. Pre-rendered rather than a render
   * function, same reason `card`/`listRow` are: this is a Client Component,
   * and Next's RSC boundary can't serialize functions from a Server
   * Component parent.
   */
  addTile?: React.ReactNode;
  searchPlaceholder?: string;
  emptyLabel: string;
  /**
   * Self-contained, generic attribute filters (client-side, matched against
   * each entry's `filterValues`) — for pages whose whole list is already
   * loaded client-side (Food Items, Add-ons, Inventory, Customers).
   */
  filterOptions?: CatalogFilterOption[];
  /**
   * A pre-built, externally-controlled filter bar (e.g. a server
   * URL-searchParams-driven `<Select>`, like Orders'/Quotations'/Enquiries'
   * existing status filters) rendered in the same toolbar position as
   * `filterOptions` would be. Use this instead of `filterOptions` when a
   * page's filtering already happens server-side — same visual slot, no
   * behavior change to a filter that already works.
   */
  filters?: React.ReactNode;
  /** Client-side sort of the (already search/filter-narrowed) entries. Omit to hide the Sort control entirely. */
  sortOptions?: CatalogSortOption[];
  /** Rows per page to start with: 10, 25 or 50 (default 10). Paging only appears once there are more entries than this. */
  pageSize?: PageSizeOption;
  /** Which view renders first — Grid suits visual catalogs, List suits tabular data (e.g. Inventory). Defaults to "grid". */
  defaultView?: "grid" | "list";
  /** Grid column classes, for cards too wide for the default 1-2-3-4 columns (e.g. Orders). */
  gridColumnsClassName?: string;
  /**
   * List view as a rounded card with small uppercase column headings, for
   * rows that carry richer two-line cells (e.g. Orders). Default is the plain table.
   */
  richList?: boolean;
}

function matchesFilter(entry: CatalogEntry, key: string, selected: string): boolean {
  const value = entry.filterValues?.[key];
  if (Array.isArray(value)) return value.includes(selected);
  return value === selected;
}

// Shared card-based grid/list browser (AJ, 2026-09-14; extended 2026-09-17
// with filters/sort/pagination to match AJ's Food Items reference design)
// used by every catalog-shaped list page — Menu Catalog's Categories/Items/
// Menus, Add-ons, Events, Inventory, Customers, Enquiries, Quotations,
// Orders. One component, not nine reimplementations, per this project's
// existing "3+ reuses -> shared component" convention (DashboardCardHeader
// is the precedent).
//
// Takes pre-rendered JSX per entry (built server-side in each page.tsx), not
// render-prop functions: this is itself a Client Component ("use client",
// for the search/filter/sort/view/page state below), and Next.js's RSC
// boundary can't serialize plain functions passed down from a Server
// Component parent — only already-rendered elements/plain data survive that
// boundary. Filtering/sorting/pagination are client-side — confirmed
// sufficient at expected catalog sizes (same judgment call the original
// search already made).
export function CatalogBrowser({
  entries,
  columns,
  addTile,
  searchPlaceholder,
  emptyLabel,
  filterOptions,
  filters,
  sortOptions,
  pageSize: initialPageSize = DEFAULT_PAGE_SIZE,
  defaultView = "grid",
  gridColumnsClassName = "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
  richList = false,
}: CatalogBrowserProps) {
  const t = useTranslations("common.catalog");
  const { number } = useMoney();
  // Indic words run longer: outside English list headers may wrap. (The sort box grows past 160 px for any long label, English "Longest Overdue First" too.)
  const english = useLocale() === "en";
  const [view, setView] = useState<"grid" | "list">(defaultView);
  const [query, setQuery] = useState("");
  const [activeFilters, setActiveFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState(sortOptions?.[0]?.value);
  const [page, setPage] = useState(1);
  // The viewer's choice follows them from list to list (a per-viewer convenience only: any storage failure is ignored).
  const savedPageSize = useSyncExternalStore(subscribePageSize, readSavedPageSize, () => null);
  const pageSize = savedPageSize ?? initialPageSize;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (q && !entry.searchText.toLowerCase().includes(q)) return false;
      for (const [key, selected] of Object.entries(activeFilters)) {
        if (selected && selected !== "ALL" && !matchesFilter(entry, key, selected)) return false;
      }
      return true;
    });
  }, [entries, query, activeFilters]);

  const sorted = useMemo(() => {
    const option = sortOptions?.find((o) => o.value === sort);
    if (!option) return filtered;
    const dir = option.direction === "desc" ? -1 : 1;
    return [...filtered].sort((a, b) => {
      const av = a.sortValues?.[option.key] ?? "";
      const bv = b.sortValues?.[option.key] ?? "";
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    });
  }, [filtered, sortOptions, sort]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paged = sorted.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function changePageSize(size: PageSizeOption) {
    setPage(1);
    try {
      window.localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(size));
    } catch {}
    window.dispatchEvent(new Event(PAGE_SIZE_EVENT));
  }

  function resetPage() {
    setPage(1);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              resetPage();
            }}
            placeholder={searchPlaceholder ?? t("searchPlaceholder")}
            className="pl-8"
            aria-label={t("search")}
          />
        </div>

        {filterOptions?.map((filter) => (
          <Select
            key={filter.key}
            items={{ ALL: filter.allLabel, ...Object.fromEntries(filter.options.map((o) => [o.value, o.label])) }}
            value={activeFilters[filter.key] ?? "ALL"}
            onValueChange={(value) => {
              setActiveFilters((prev) => ({ ...prev, [filter.key]: value ?? "ALL" }));
              resetPage();
            }}
          >
            {/* "Filter by X", not bare "X" — a bare "Type"/"Category" aria-label
                collides with an identically-labeled form field inside an
                Add/Edit dialog open on the same page (a real, not
                hypothetical, strict-mode failure caught via the E2E suite). */}
            <SelectTrigger aria-label={t("filterBy", { label: filter.allLabel })} className={filter.className ?? "w-40"}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="w-auto min-w-(--anchor-width)">
              <SelectItem value="ALL">{filter.allLabel}</SelectItem>
              {filter.options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ))}

        {/* Elements a server page passes in are flagged by React as list children next to the sibling arrays; a keyed wrapper settles it once, for every page. */}
        {filters && <Fragment key="catalog-filters">{filters}</Fragment>}

        {sortOptions && sortOptions.length > 0 && (
          <div className="flex shrink-0 items-center gap-2">
            <Select
              items={Object.fromEntries(sortOptions.map((o) => [o.value, o.label]))}
              value={sort}
              onValueChange={(value) => {
                setSort(value ?? sortOptions[0]?.value);
                resetPage();
              }}
            >
              <SelectTrigger aria-label={t("sortBy")} className="w-auto max-w-full min-w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="w-auto min-w-(--anchor-width)">
                {sortOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <ViewToggle view={view} onChange={setView} />
      </div>
      <Separator />

      {view === "grid" ? (
        <div className={`grid gap-4 ${gridColumnsClassName}`}>
          {currentPage === 1 && addTile && <Fragment key="catalog-add-tile">{addTile}</Fragment>}
          {paged.map((entry) =>
            entry.href && !entry.cardOwnsLink ? (
              <Link key={entry.id} href={entry.href} className="block">
                <Card className="h-full overflow-hidden py-0 transition-shadow hover:shadow-md">{entry.card}</Card>
              </Link>
            ) : (
              <Card key={entry.id} className="h-full overflow-hidden py-0 transition-shadow hover:shadow-md">
                {entry.card}
              </Card>
            ),
          )}
          {filtered.length === 0 && entries.length > 0 && (
            <p className="col-span-full py-8 text-center text-sm text-muted-foreground">{t("noMatches", { query })}</p>
          )}
        </div>
      ) : (
        <>
          <div className={richList ? "overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10" : undefined}>
            <Table>
              <TableHeader className={richList ? "bg-muted" : undefined}>
                <TableRow>
                  {columns.map((column, index) => {
                    const headClassName = richList ? `h-12 px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase${english ? "" : " whitespace-normal"}` : undefined;
                    return index === columns.length - 1 ? (
                      <TableHead key={column} className={headClassName}>
                        <span className="sr-only">{column}</span>
                      </TableHead>
                    ) : (
                      <TableHead key={column} className={headClassName}>
                        {column}
                      </TableHead>
                    );
                  })}
                </TableRow>
              </TableHeader>
              <TableBody>
                {paged.map((entry) => (
                  <TableRow
                    key={entry.id}
                    className={entry.href ? "cursor-pointer" : undefined}
                    onClick={
                      entry.href
                        ? (event) => {
                            // Buttons/links inside the row (and dialogs they open — portals bubble
                            // through React but aren't DOM descendants) must not trigger the row link.
                            const target = event.target as HTMLElement;
                            if (!event.currentTarget.contains(target) || target.closest("a, button, input, [role='button'], [role='menuitem']")) return;
                            window.location.href = entry.href!;
                          }
                        : undefined
                    }
                  >
                    {entry.listRow}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {entries.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{emptyLabel}</p>}
          {entries.length > 0 && filtered.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("noMatches", { query })}</p>
          )}
        </>
      )}

      {/* Paging (design system: Paging and empty): "Showing 1–10 of 42" left; rows per page, Previous / Next (outline md) and "Page 2 of 5" right. Shown once there are more than 10 entries. */}
      {sorted.length > PAGE_SIZE_OPTIONS[0] && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-sm text-muted-foreground" data-testid="catalog-paging">
          <span>
            {t("showing", { from: (currentPage - 1) * pageSize + 1, to: (currentPage - 1) * pageSize + paged.length, total: number(sorted.length) })}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span>{t("rowsPerPage")}</span>
              <Select
                items={Object.fromEntries(PAGE_SIZE_OPTIONS.map((n) => [String(n), String(n)]))}
                value={String(pageSize)}
                onValueChange={(v) => changePageSize(Number(v) as PageSizeOption)}
              >
                <SelectTrigger size="md" aria-label={t("rowsPerPage")} className="w-20">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAGE_SIZE_OPTIONS.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {totalPages > 1 && (
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="md" aria-label={t("previousPage")} disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
                  <ChevronLeft className="size-4" aria-hidden /> {t("previous")}
                </Button>
                <span>
                  {t("page", { page: currentPage, pages: totalPages })}
                </span>
                <Button type="button" variant="outline" size="md" aria-label={t("nextPage")} disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}>
                  {t("next")} <ChevronRight className="size-4" aria-hidden />
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
