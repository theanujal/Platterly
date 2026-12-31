import Link from "next/link";
import { Eye, Mail, MessageSquare, Phone, ShoppingBag, CalendarDays } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableCell } from "@/components/ui/table";
import { WhatsAppIcon } from "@/components/icons/whatsapp-icon";
import { formatPhoneDisplay } from "@/lib/phone";
import { INDIA_CHAT, messageLinks, type ChatLink, type ChatSetup } from "@/lib/chat-links";
import { useLocale, useTimeZone, useTranslations } from "next-intl";
import { DEFAULT_TIME_ZONE } from "@/lib/time/timezone";
import type { Locale } from "@platterly/messages";
import { formatCustomerDay } from "../customer-format";

export interface CustomerDisplayData {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  status: "CUSTOMER" | "LEAD";
  isActive: boolean;
  orderCount: number;
  lastOrderAt: Date | null;
}

// Initials avatars take one of the existing accent tones, picked from the name
// so a customer keeps the same color everywhere (AJ's reference, 2026-09-30).
const AVATAR_TONES = [
  "bg-tone-orange/10 text-tone-orange",
  "bg-info/10 text-info",
  "bg-tone-pink/10 text-tone-pink",
  "bg-success/10 text-success",
  "bg-tone-violet/10 text-tone-violet",
  "bg-tone-cyan/10 text-tone-cyan",
  "bg-tone-yellow/10 text-tone-yellow",
  "bg-tone-teal/10 text-tone-teal",
] as const;

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const letters = parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0];
  return letters.toUpperCase();
}

function avatarTone(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export function CustomerAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <div className={cn("flex size-12 shrink-0 items-center justify-center rounded-full text-base font-semibold", avatarTone(name), className)}>
      {initialsOf(name)}
    </div>
  );
}

export function CustomerStatusBadge({ status }: { status: CustomerDisplayData["status"] }) {
  const t = useTranslations("customers.card");
  return <Badge variant={status === "CUSTOMER" ? "info" : "warning"}>{status === "CUSTOMER" ? t("customer") : t("lead")}</Badge>;
}

/** Null until the caterer has claimed a real public link — the placeholder slug must never be sent to a customer. */
/** The send-menu links for the kitchen's chat buttons (W8: WhatsApp and/or text), or null until a real public link is claimed. */
export function buildMenuMessageLinks(customer: Pick<CustomerDisplayData, "name" | "phone">, organizationName: string, menuUrl: string | null, chat: ChatSetup = INDIA_CHAT): ChatLink[] | null {
  if (!menuUrl) return null;
  const message = `Hi ${customer.name}, this is ${organizationName}. Here's our menu — pick your dishes and plan your event: ${menuUrl}`;
  return messageLinks(customer.phone, chat, message);
}

/** One button per chat link; with no claimed link yet, one disabled button that says why (as before W8). */
export function SendMenuButton({ links, className }: { links: ChatLink[] | null; className?: string }) {
  const t = useTranslations("customers.card");
  if (!links) {
    return (
      <Button size="md" className={cn("bg-[#25D366]/15 text-[#128C4A] hover:bg-[#25D366]/25", className)} disabled title={t("claimLinkFirst")} nativeButton>
        <WhatsAppIcon className="size-4" />
        {t("sendMenu")}
      </Button>
    );
  }
  return links.map((link) =>
    link.channel === "WHATSAPP" ? (
      <Button key={link.channel} size="md" className={cn("bg-[#25D366]/15 text-[#128C4A] hover:bg-[#25D366]/25", className)} disabled={false} render={<a href={link.href} target="_blank" rel="noreferrer" />} nativeButton={false}>
        <WhatsAppIcon className="size-4" />
        {t("sendMenu")}
      </Button>
    ) : (
      <Button key={link.channel} size="md" variant="outline" className={className} render={<a href={link.href} />} nativeButton={false}>
        <MessageSquare className="size-4" />
        {t("textMenu")}
      </Button>
    ),
  );
}

export function ViewCustomerButton({ id, name }: { id: string; name: string }) {
  const t = useTranslations("customers.card");
  return (
    <Button variant="outline" size="md" className="w-[38px] px-0" aria-label={t("view", { name })} render={<Link href={`/customers/${id}`} />} nativeButton={false}>
      <Eye className="size-4" />
    </Button>
  );
}

export function CustomerCard({ customer, menuLinks, editAction }: { customer: CustomerDisplayData; menuLinks: ChatLink[] | null; editAction: React.ReactNode }) {
  const t = useTranslations("customers.card");
  const locale = useLocale() as Locale;
  const timeZone = useTimeZone() ?? DEFAULT_TIME_ZONE;
  return (
    <div className="flex flex-col gap-4 p-5">
      <div className="flex items-start gap-4">
        <CustomerAvatar name={customer.name} className="size-14" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <Link href={`/customers/${customer.id}`} className="min-w-0 truncate text-base font-semibold hover:underline">
              {customer.name}
            </Link>
            <div className="-mt-1 -mr-2 flex shrink-0 items-center gap-1.5">
              <CustomerStatusBadge status={customer.status} />
              {!customer.isActive && <Badge variant="neutral">{t("inactive")}</Badge>}
              {editAction}
            </div>
          </div>
          <a href={`tel:${customer.phone}`} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <Phone className="size-4 shrink-0" />
            {formatPhoneDisplay(customer.phone)}
          </a>
          {customer.email && (
            <a href={`mailto:${customer.email}`} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
              <Mail className="size-4 shrink-0" />
              <span className="truncate">{customer.email}</span>
            </a>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 divide-x border-t pt-4">
        <div className="flex items-center gap-3 pr-3">
          <ShoppingBag className="size-5 shrink-0 text-muted-foreground" />
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">{t("totalOrders")}</span>
            <span className="text-base font-semibold">{customer.orderCount}</span>
          </div>
        </div>
        <div className="flex items-center gap-3 pl-4">
          <CalendarDays className="size-5 shrink-0 text-muted-foreground" />
          <div className="flex flex-col">
            <span className="text-xs text-muted-foreground">{t("lastOrder")}</span>
            <span className="text-base font-semibold whitespace-nowrap [&:not(:lang(en))]:whitespace-normal">{formatCustomerDay(customer.lastOrderAt, locale, timeZone)}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {/* Other languages: the long send label wraps instead of pushing the eye button out of the card. */}
        <SendMenuButton links={menuLinks} className="flex-1 [&:not(:lang(en))]:h-auto [&:not(:lang(en))]:min-h-[38px] [&:not(:lang(en))]:min-w-0 [&:not(:lang(en))]:shrink [&:not(:lang(en))]:py-1.5 [&:not(:lang(en))]:text-center [&:not(:lang(en))]:whitespace-normal" />
        <ViewCustomerButton id={customer.id} name={customer.name} />
      </div>
    </div>
  );
}

/** The list view's cells — same data as the card, merged the way Orders' rich list merges its own. */
export function CustomerListCells({ customer, menuLinks, editAction }: { customer: CustomerDisplayData; menuLinks: ChatLink[] | null; editAction: React.ReactNode }) {
  const t = useTranslations("customers.card");
  const locale = useLocale() as Locale;
  const timeZone = useTimeZone() ?? DEFAULT_TIME_ZONE;
  return (
    <>
      <TableCell className="px-3 py-3">
        <div className="flex items-center gap-3">
          <CustomerAvatar name={customer.name} className="size-10 text-sm" />
          <Link href={`/customers/${customer.id}`} className="max-w-48 truncate font-semibold hover:underline">
            {customer.name}
          </Link>
        </div>
      </TableCell>
      <TableCell className="px-3 py-3">
        <div className="flex flex-col gap-0.5 text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <Phone className="size-4 shrink-0" />
            {formatPhoneDisplay(customer.phone)}
          </span>
          {customer.email && (
            <span className="flex items-center gap-2">
              <Mail className="size-4 shrink-0" />
              <span className="max-w-52 truncate">{customer.email}</span>
            </span>
          )}
        </div>
      </TableCell>
      <TableCell className="px-3 py-3">
        <div className="flex flex-wrap gap-1.5">
          <CustomerStatusBadge status={customer.status} />
          {!customer.isActive && <Badge variant="neutral">{t("inactive")}</Badge>}
        </div>
      </TableCell>
      <TableCell className="px-3 py-3">
        <span className="flex items-center gap-2 text-sm font-medium">
          <ShoppingBag className="size-5 shrink-0 text-muted-foreground" />
          {customer.orderCount}
        </span>
      </TableCell>
      <TableCell className="px-3 py-3">
        <span className="flex items-center gap-2 text-sm font-medium whitespace-nowrap">
          <CalendarDays className="size-5 shrink-0 text-muted-foreground" />
          {formatCustomerDay(customer.lastOrderAt, locale, timeZone)}
        </span>
      </TableCell>
      <TableCell className="px-3 py-3">
        <div className="flex items-center justify-end gap-1">
          {menuLinks === null ? (
            <Button variant="ghost" size="icon-sm" aria-label={t("sendMenuTo", { name: customer.name })} className="text-[#128C4A]" disabled nativeButton>
              <WhatsAppIcon className="size-4" />
            </Button>
          ) : (
            menuLinks.map((link) =>
              link.channel === "WHATSAPP" ? (
                <Button key={link.channel} variant="ghost" size="icon-sm" aria-label={t("sendMenuTo", { name: customer.name })} className="text-[#128C4A]" disabled={false} render={<a href={link.href} target="_blank" rel="noreferrer" />} nativeButton={false}>
                  <WhatsAppIcon className="size-4" />
                </Button>
              ) : (
                <Button key={link.channel} variant="ghost" size="icon-sm" aria-label={t("textMenuTo", { name: customer.name })} render={<a href={link.href} />} nativeButton={false}>
                  <MessageSquare className="size-4" />
                </Button>
              ),
            )
          )}
          <Button variant="ghost" size="icon-sm" aria-label={t("view", { name: customer.name })} render={<Link href={`/customers/${customer.id}`} />} nativeButton={false}>
            <Eye className="size-4" />
          </Button>
          {editAction}
        </div>
      </TableCell>
    </>
  );
}
