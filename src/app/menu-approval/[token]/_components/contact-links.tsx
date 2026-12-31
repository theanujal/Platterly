import { Mail, MessageSquare, Phone } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";
import { WhatsAppIcon } from "@/components/icons/whatsapp-icon";
import { formatPhoneDisplay, whatsappDigits } from "@/lib/phone";
import { INDIA_CHAT, messageLinks, type ChatSetup } from "@/lib/chat-links";

/**
 * Call, WhatsApp and email the kitchen as full-width buttons, WhatsApp in its own green (AJ, 2026-10-14 / 2026-10-17). Renders nothing when the kitchen gave no contact.
 * W8: Call always (as before); then the kitchen's chat buttons, WhatsApp and/or a text message (India: WhatsApp, as before).
 */
export function ContactLinks({ contact, message, chat = INDIA_CHAT }: { contact: { phone: string | null; email: string | null }; message?: string; chat?: ChatSetup }) {
  if (!contact.phone && !contact.email) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="contact-links">
      {contact.phone && (
        <a href={`tel:+${whatsappDigits(contact.phone, chat.phoneCode)}`} className={cn(buttonVariants({ variant: "outline", size: "md" }), "w-full")}>
          <Phone className="size-4" /> Call {formatPhoneDisplay(contact.phone)}
        </a>
      )}
      {messageLinks(contact.phone, chat, message).map((link) =>
        link.channel === "WHATSAPP" ? (
          <a key={link.channel} href={link.href} target="_blank" rel="noopener" className={cn(buttonVariants({ size: "md" }), "w-full bg-[#25D366] text-white hover:bg-[#1FAD54]")}>
            <WhatsAppIcon className="size-4" /> WhatsApp
          </a>
        ) : (
          <a key={link.channel} href={link.href} className={cn(buttonVariants({ variant: "outline", size: "md" }), "w-full")}>
            <MessageSquare className="size-4" /> Text
          </a>
        ),
      )}
      {contact.email && (
        <a href={`mailto:${contact.email}`} className={cn(buttonVariants({ variant: "outline", size: "md" }), "w-full")}>
          <Mail className="size-4" /> Email
        </a>
      )}
    </div>
  );
}
