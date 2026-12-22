"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { User } from "lucide-react";
import { AddDrawer, DrawerForm, FormDrawer, useIsDirty } from "@/components/catalog/form-drawer";
import { CatalogCardMenu } from "@/components/catalog/catalog-card-menu";
import { IconInput } from "@/components/ui/icon-input";
import { Label } from "@/components/ui/label";
import { PhoneInput } from "@/components/ui/phone-input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ALL_STAFF_DUTIES } from "@/modules/employees/duty";
import { createStaffMemberAction, deleteStaffMemberAction, updateStaffMemberAction, type ActionResult, type StaffMemberPayload } from "../actions";

const EMPTY: StaffMemberPayload = { name: "", phone: "", defaultDuty: "SERVING", notes: "", isActive: true };

export function StaffMemberForm({ initialValues, submitLabel, requireChange, onSubmit, onSuccess, onCancel }: { initialValues: StaffMemberPayload; submitLabel: string; requireChange?: boolean; onSubmit: (p: StaffMemberPayload) => Promise<ActionResult>; onSuccess: () => void; onCancel: () => void }) {
  const t = useTranslations("staff.drawer");
  const tDuty = useTranslations("staffDuty");
  const dutyLabel = Object.fromEntries(ALL_STAFF_DUTIES.map((d) => [d, tDuty(d)]));
  const [values, setValues] = useState(initialValues);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const dirty = useIsDirty(values);
  const set = <K extends keyof StaffMemberPayload>(key: K, value: StaffMemberPayload[K]) => setValues((v) => ({ ...v, [key]: value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const result = await onSubmit(values);
    setPending(false);
    if (!result.ok) return setError(result.error);
    onSuccess();
  }

  return (
    <DrawerForm dirty={dirty}
      onSubmit={submit}
      error={error}
      pending={pending}
      submitLabel={submitLabel}
      requireChange={requireChange}
      onCancel={onCancel}
      active={{ id: "staff-active", checked: values.isActive, onChange: (c) => set("isActive", c), onLabel: t("activeOn"), offLabel: t("activeOff") }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="staff-name">{t("name")}</Label>
        <IconInput icon={User} id="staff-name" required value={values.name} onChange={(e) => set("name", e.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="staff-phone">{t("phone")}</Label>
        <PhoneInput id="staff-phone" value={values.phone} onChange={(v) => set("phone", v)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="staff-duty">{t("duty")}</Label>
        <Select items={dutyLabel} value={values.defaultDuty} onValueChange={(v) => set("defaultDuty", v ?? values.defaultDuty)}>
          <SelectTrigger id="staff-duty" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ALL_STAFF_DUTIES.map((d) => (
              <SelectItem key={d} value={d}>
                {dutyLabel[d]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="staff-notes">{t("notes")}</Label>
        <Textarea id="staff-notes" value={values.notes} onChange={(e) => set("notes", e.target.value)} />
      </div>
    </DrawerForm>
  );
}

export function AddStaffMemberDialog() {
  const router = useRouter();
  const t = useTranslations("staff.drawer");
  return (
    <AddDrawer buttonLabel={t("button")} tileLabel={t("button")} tileDescription={t("tileDescription")} title={t("title")} description={t("description")}>
      {(close) => (
        <StaffMemberForm
          initialValues={EMPTY}
          submitLabel={t("add")}
          onSubmit={createStaffMemberAction}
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

export function StaffMemberRowActions({ id, name, initialValues, canEdit, canDelete }: { id: string; name: string; initialValues: StaffMemberPayload; canEdit: boolean; canDelete: boolean }) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const t = useTranslations("staff");
  const tCommon = useTranslations("common");
  if (!canEdit && !canDelete) return null;
  return (
    <>
      <CatalogCardMenu
        name={name}
        entityLabel="Staff Member"
        variant="plain"
        labels={{
          edit: t("menu.edit"),
          editName: (n) => t("menu.editName", { name: n }),
          delete: t("menu.delete"),
          deleteName: (n) => t("menu.deleteName", { name: n }),
          deleteTitle: (n) => t("menu.deleteTitle", { name: n }),
          cancel: tCommon("cancel"),
          deleting: t("menu.deleting"),
        }}
        onEdit={() => (canEdit ? setEditOpen(true) : undefined)}
        onDelete={() => (canDelete ? deleteStaffMemberAction(id) : Promise.resolve({ ok: false as const, error: t("errors.cannotDelete") }))}
        deleteDescription={t("menu.deleteDescription")}
      />
      <FormDrawer open={editOpen} onOpenChange={setEditOpen} title={t("drawer.editTitle")}>
        <StaffMemberForm
          key={JSON.stringify(initialValues)}
          initialValues={initialValues}
          submitLabel={t("drawer.save")}
          requireChange
          onSubmit={(p) => updateStaffMemberAction(id, p)}
          onCancel={() => setEditOpen(false)}
          onSuccess={() => {
            setEditOpen(false);
            router.refresh();
          }}
        />
      </FormDrawer>
    </>
  );
}
