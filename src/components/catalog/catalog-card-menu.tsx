"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Eye, EyeOff, MoreVertical, Pencil, Trash2, type LucideIcon } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { IconTip } from "@/components/ui/icon-tip";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLinkItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type Result = { ok: true; name?: string } | { ok: false; error: string };

/** Every word the menu shows. A text with the record's (or entity's) name in it is a function of that name. */
export interface CatalogMenuLabels {
  edit: string;
  editName: (name: string) => string;
  editEntity: (entity: string) => string;
  duplicate: string;
  duplicateName: (name: string) => string;
  delete: string;
  deleteName: (name: string) => string;
  actionsFor: (name: string) => string;
  activate: string;
  deactivate: string;
  deleteTitle: (name: string) => string;
  cancel: string;
  deleting: string;
  duplicateTitle: (name: string) => string;
  duplicateBody: (name: string) => string;
  duplicating: string;
  duplicated: string;
  createdBody: (name: string) => string;
  ok: string;
  failed: string;
}

/** Today's English. Pages not yet translated pass no labels and render exactly as before (L2 area 6, decision 3). */
export const DEFAULT_CATALOG_MENU_LABELS: CatalogMenuLabels = {
  edit: "Edit",
  editName: (name) => `Edit ${name}`,
  editEntity: (entity) => `Edit ${entity}`,
  duplicate: "Duplicate",
  duplicateName: (name) => `Duplicate ${name}`,
  delete: "Delete",
  deleteName: (name) => `Delete ${name}`,
  actionsFor: (name) => `Actions for ${name}`,
  activate: "Activate",
  deactivate: "Deactivate",
  deleteTitle: (name) => `Delete "${name}"?`,
  cancel: "Cancel",
  deleting: "Deleting…",
  duplicateTitle: (name) => `Duplicate "${name}"?`,
  duplicateBody: (name) => `A copy called "${name} (Copy)" will be created.`,
  duplicating: "Duplicating…",
  duplicated: "Duplicated",
  createdBody: (name) => `Created "${name}". It is in the list now.`,
  ok: "OK",
  failed: "That didn't work",
};

interface CatalogCardMenuProps {
  /** The record's own name, for aria-labels and the delete prompt. */
  name: string;
  /** "Menu Type", "Food Item"… — used in "Edit Menu Type". */
  entityLabel: string;
  /** Only needed alongside `onSetActive`. */
  isActive?: boolean;
  /** Extra entity-specific actions (e.g. Inventory's Stock In / Out), listed after Edit. `ariaLabel` names the icon in list rows. */
  extraActions?: { label: string; ariaLabel: string; icon: LucideIcon; onClick: () => void }[];
  /** "overlay": ⋮ menu on the card image. "plain": list-row icons — Edit, Duplicate, Delete. */
  variant?: "overlay" | "plain";
  /** Opens the entity's edit dialog, or (for page-based edit) links to its edit page. */
  onEdit?: () => void;
  editHref?: string;
  /** Omit an action an entity doesn't have (Inventory has no Active state). */
  onDuplicate?: () => Promise<Result>;
  onSetActive?: (active: boolean) => Promise<Result>;
  onDelete: () => Promise<Result>;
  deleteDescription: string;
  /** A translated page's words; any left out stay English. */
  labels?: Partial<CatalogMenuLabels>;
}

/**
 * The 3-dot menu on every Menu Catalog card and row (AJ, 2026-09-30): Edit,
 * Duplicate, Activate / Deactivate, Delete. The delete confirmation and the
 * error notice are rendered beside the menu, not inside it — a dialog owned
 * by a menu item unmounts the moment the menu closes.
 */
export function CatalogCardMenu({
  name,
  entityLabel,
  isActive = true,
  extraActions = [],
  variant = "overlay",
  onEdit,
  editHref,
  onDuplicate,
  onSetActive,
  onDelete,
  deleteDescription,
  labels,
}: CatalogCardMenuProps) {
  const L = { ...DEFAULT_CATALOG_MENU_LABELS, ...labels };
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Duplicate asks first, then says what it made (AJ, 2026-10-14).
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [created, setCreated] = useState<string | null>(null);

  async function run(action: () => Promise<Result>) {
    const result = await action();
    if (!result.ok) {
      setNotice(result.error);
      return;
    }
    router.refresh();
  }

  async function handleDuplicate() {
    if (!onDuplicate) return;
    setPending(true);
    const result = await onDuplicate();
    setPending(false);
    setDuplicateOpen(false);
    if (!result.ok) {
      setNotice(result.error);
      return;
    }
    setCreated(result.name ?? `${name} (Copy)`);
    router.refresh();
  }

  async function handleDelete() {
    setPending(true);
    setDeleteError(null);
    const result = await onDelete();
    setPending(false);
    if (!result.ok) {
      setDeleteError(result.error);
      return;
    }
    setConfirmOpen(false);
    router.refresh();
  }

  const trigger =
    variant === "plain" ? (
      <div className="flex items-center gap-0.5">
        {extraActions.map((action) => (
          <IconTip key={action.label} label={action.label}>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={action.ariaLabel} onClick={action.onClick}>
              <action.icon className="size-4" />
            </Button>
          </IconTip>
        ))}
        <IconTip label={L.edit}>
          {editHref ? (
            <Button variant="ghost" size="icon-sm" aria-label={L.editName(name)} render={<Link href={editHref} />} nativeButton={false}>
              <Pencil className="size-4" />
            </Button>
          ) : (
            <Button type="button" variant="ghost" size="icon-sm" aria-label={L.editName(name)} onClick={onEdit}>
              <Pencil className="size-4" />
            </Button>
          )}
        </IconTip>
        {onDuplicate && (
          <IconTip label={L.duplicate}>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={L.duplicateName(name)} onClick={() => setDuplicateOpen(true)}>
              <Copy className="size-4" />
            </Button>
          </IconTip>
        )}
        <IconTip label={L.delete}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={L.deleteName(name)}
            onClick={() => {
              setDeleteError(null);
              setConfirmOpen(true);
            }}
          >
            <Trash2 className="size-4" />
          </Button>
        </IconTip>
      </div>
    ) : (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="outline"
              size="icon"
              className="size-10 border-transparent bg-background text-foreground shadow-sm hover:bg-background/90"
              aria-label={L.actionsFor(name)}
            />
          }
        >
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="min-w-48">
          {editHref ? (
            <DropdownMenuLinkItem render={<Link href={editHref} />}>
              <Pencil />
              {L.editEntity(entityLabel)}
            </DropdownMenuLinkItem>
          ) : (
            <DropdownMenuItem onClick={onEdit}>
              <Pencil />
              {L.editEntity(entityLabel)}
            </DropdownMenuItem>
          )}
          {extraActions.map((action) => (
            <DropdownMenuItem key={action.label} onClick={action.onClick}>
              <action.icon />
              {action.label}
            </DropdownMenuItem>
          ))}
          {onDuplicate && (
            <DropdownMenuItem onClick={() => setDuplicateOpen(true)}>
              <Copy />
              {L.duplicate}
            </DropdownMenuItem>
          )}
          {onSetActive && (
            <DropdownMenuItem onClick={() => void run(() => onSetActive(!isActive))}>
              {isActive ? <EyeOff /> : <Eye />}
              {isActive ? L.deactivate : L.activate}
            </DropdownMenuItem>
          )}
          <div role="separator" className="-mx-1 my-1 h-px bg-border" />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              setDeleteError(null);
              setConfirmOpen(true);
            }}
          >
            <Trash2 />
            {L.delete}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );

  return (
    <>
      {trigger}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{L.deleteTitle(name)}</AlertDialogTitle>
            <AlertDialogDescription>{deleteDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && (
            <p role="alert" className="text-sm text-destructive">
              {deleteError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>{L.cancel}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={pending} onClick={handleDelete}>
              {pending ? L.deleting : L.delete}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={duplicateOpen} onOpenChange={(open) => !pending && setDuplicateOpen(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{L.duplicateTitle(name)}</AlertDialogTitle>
            <AlertDialogDescription>{L.duplicateBody(name)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{L.cancel}</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                void handleDuplicate();
              }}
            >
              {pending ? L.duplicating : L.duplicate}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={created !== null} onOpenChange={(open) => !open && setCreated(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{L.duplicated}</AlertDialogTitle>
            <AlertDialogDescription>{L.createdBody(created ?? "")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setCreated(null)}>{L.ok}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={notice !== null} onOpenChange={(open) => !open && setNotice(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{L.failed}</AlertDialogTitle>
            <AlertDialogDescription>{notice}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={() => setNotice(null)}>{L.ok}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
