"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/session";
import { refetchInrTotal } from "@/modules/billing/billing";
import { BillingError } from "@/modules/billing/billing-error";

export interface InrFormState {
  error?: string;
  missing?: boolean;
}

/** Asks Razorpay again for a foreign payment's rupee amount (W10). */
export async function refetchInrAction(_prev: InrFormState, formData: FormData): Promise<InrFormState> {
  const staff = await requireStaff();
  const paymentId = String(formData.get("paymentId") ?? "");
  try {
    const inr = await refetchInrTotal(paymentId, staff.id);
    revalidatePath(`/payments/${paymentId}`);
    return inr === null ? { missing: true } : {};
  } catch (error) {
    if (error instanceof BillingError) return { error: error.message };
    throw error;
  }
}
