import { isValidPhone, normalizePhone, whatsappDigits } from "@/lib/phone";

// Client-safe. The "Send on WhatsApp" link beside Copy link on the Menu Approval tab (#127), worded like the quotation's.

const MESSAGE = {
  approval: "Here is your menu for approval:",
  venue: "Please share the venue and delivery details for your event here:",
} as const;

/** A wa.me link to the customer with a ready message and the link, or null when the customer has no usable number. */
export function approvalWhatsAppUrl(input: { phone: string | null | undefined; customerName: string; kitchenName: string; link: string; purpose: keyof typeof MESSAGE }): string | null {
  if (!input.phone || !isValidPhone(normalizePhone(input.phone))) return null;
  const text = `Hi ${input.customerName}, this is ${input.kitchenName}. ${MESSAGE[input.purpose]} ${input.link}`;
  return `https://wa.me/${whatsappDigits(input.phone)}?text=${encodeURIComponent(text)}`;
}
