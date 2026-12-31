import { INDIA_CHAT, messageLinks, type ChatLink, type ChatSetup } from "@/lib/chat-links";

// Client-safe. The "Send on WhatsApp" (and, W8, "Send by text") links beside Copy link on the Menu Approval tab (#127), worded like the quotation's.

const MESSAGE = {
  approval: "Here is your menu for approval:",
  venue: "Please share the venue and delivery details for your event here:",
} as const;

/** The kitchen's chat links to the customer with a ready message and the link; none when the customer has no usable number. */
export function approvalChatLinks(input: { phone: string | null | undefined; customerName: string; kitchenName: string; link: string; purpose: keyof typeof MESSAGE; chat?: ChatSetup }): ChatLink[] {
  const text = `Hi ${input.customerName}, this is ${input.kitchenName}. ${MESSAGE[input.purpose]} ${input.link}`;
  return messageLinks(input.phone, input.chat ?? INDIA_CHAT, text);
}
