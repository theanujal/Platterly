"use server";

import { addCustomerNote, updateCustomerNote, deleteCustomerNote } from "@/modules/customers/customer-notes";
import { revalidatePath } from "next/cache";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { createCustomer, updateCustomer, deleteCustomer, type CustomerInput } from "@/modules/customers/customer";
import type { EnquiryLeadSource } from "@/generated/prisma/enums";
import { stringField } from "@/lib/form-data";
import { getTranslations } from "next-intl/server";
import { KeyedError, ValidationError, userMessage, type Translate } from "@/lib/errors";
import { deleteRefusalText, type DeleteRefusal } from "./delete-refusal";

export type ActionResult = { ok: true } | { ok: false; error: string };

function buildInput(formData: FormData): CustomerInput {
  const name = stringField(formData, "name");
  if (!name) throw new ValidationError("Name is required.", { key: "customers.errors.nameRequired" });
  const phone = stringField(formData, "phone");
  if (!phone) throw new ValidationError("Phone is required.", { key: "customers.errors.phoneRequired" });

  return {
    name,
    phone,
    email: stringField(formData, "email"),
    notes: stringField(formData, "notes"),
    isActive: formData.get("isActive") === "true",
    isEnquiry: formData.get("isEnquiry") === "true",
    leadSource: stringField(formData, "leadSource") as EnquiryLeadSource | undefined,
  };
}

/** A refused action in the person's language: keyed errors by their key, the delete refusal from its counts, anything internal as the plain fallback. */
async function failure(error: unknown): Promise<{ ok: false; error: string }> {
  const t = (await getTranslations()) as unknown as Translate;
  if (error instanceof KeyedError && error.key === "customers.errors.cannotDelete") return { ok: false, error: deleteRefusalText(t, error.params as DeleteRefusal) };
  return { ok: false, error: userMessage(error, t("orders.errors.somethingWrong"), t) };
}

export async function createCustomerAction(formData: FormData): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ customers: ["create"] }, organizationId);
  try {
    const input = buildInput(formData);
    await createCustomer(organizationId, input, session.user.id);
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/customers");
  return { ok: true };
}

export async function updateCustomerAction(id: string, formData: FormData): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ customers: ["edit"] }, organizationId);
  try {
    const input = buildInput(formData);
    await updateCustomer(organizationId, id, input, session.user.id);
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/customers");
  revalidatePath(`/customers/${id}`);
  return { ok: true };
}

export async function deleteCustomerAction(id: string): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ customers: ["delete"] }, organizationId);
  try {
    await deleteCustomer(organizationId, id, session.user.id);
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/customers");
  return { ok: true };
}

export async function addCustomerNoteAction(customerId: string, body: string): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ customers: ["edit"] }, organizationId);
  try {
    await addCustomerNote(organizationId, customerId, body, { userId: session.user.id, name: session.user.name });
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/customers/${customerId}`);
  return { ok: true };
}

export async function updateCustomerNoteAction(customerId: string, noteId: string, body: string): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ customers: ["edit"] }, organizationId);
  try {
    await updateCustomerNote(organizationId, noteId, body, session.user.id);
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/customers/${customerId}`);
  return { ok: true };
}

export async function deleteCustomerNoteAction(customerId: string, noteId: string): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ customers: ["edit"] }, organizationId);
  try {
    await deleteCustomerNote(organizationId, noteId, session.user.id);
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/customers/${customerId}`);
  return { ok: true };
}
