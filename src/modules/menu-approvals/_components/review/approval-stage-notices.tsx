"use client";

import { AlertTriangle, ArrowRight, MessageSquare } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { WhatsAppIcon } from "@/components/icons/whatsapp-icon";
import type { MenuSelectionStatus } from "@/generated/prisma/enums";
import type { ChatSetup } from "@/lib/chat-links";
import { approvalChatLinks } from "../../approval-whatsapp";
import { BANNER_CLASS, formatDateTime, stageBanner } from "./approval-format";

/** `chat`: the kitchen's chat buttons (W8); India's WhatsApp when not given. */
type WhatsAppTo = { phone: string | null; customerName: string; kitchenName: string; chat?: ChatSetup };

/** "Send on WhatsApp" (and, W8, "Send by text") beside Copy link, as on the quotation page (#127); nothing when the customer has no usable number, or for a view-only person, whose page is not given the number (#212). */
function WhatsAppLink({ to, link, purpose }: { to: WhatsAppTo; link: string; purpose: "approval" | "venue" }) {
  const t = useTranslations("menuApprovalReview.link");
  return approvalChatLinks({ ...to, link, purpose }).map((chat) =>
    chat.channel === "WHATSAPP" ? (
      <Button key={chat.channel} variant="outline" size="md" render={<a href={chat.href} target="_blank" rel="noopener noreferrer" />} nativeButton={false}>
        <WhatsAppIcon className="size-4 text-[#128C4A]" /> {t("whatsapp")}
      </Button>
    ) : (
      <Button key={chat.channel} variant="outline" size="md" render={<a href={chat.href} />} nativeButton={false}>
        <MessageSquare className="size-4" /> {t("sms")}
      </Button>
    ),
  );
}

/**
 * What the team sees under the header while the live menu is on screen: the stage banner, the customer link with Copy link, the
 * venue & delivery status and, once sent to the kitchen, the lock note. Renders nothing for a frozen version (the caller skips it).
 */
export function ApprovalStageNotices({
  status,
  currentVersion,
  withCustomer,
  liveUrl,
  whatsapp,
  venueDetailsSubmittedAt,
  lockedAt,
}: {
  status: MenuSelectionStatus;
  currentVersion: number;
  withCustomer: boolean;
  liveUrl: string | null;
  whatsapp: WhatsAppTo;
  /** ISO time the customer sent the Venue & Delivery details, or null. */
  venueDetailsSubmittedAt: string | null;
  lockedAt: Date | null;
}) {
  const t = useTranslations("menuApprovalReview");
  const tStatus = useTranslations("menuApprovalStatus");
  const locale = useLocale() as Locale;
  const banner = stageBanner(status, currentVersion);
  return (
    <>
      {banner && (
        <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm ${BANNER_CLASS[banner.tone]}`}>
          <span className="flex items-start gap-2 font-medium">
            {banner.tone === "danger" && <AlertTriangle className="mt-0.5 size-4 shrink-0" />}
            {t(`banner.${banner.code}`, { version: banner.version, status: tStatus(status) })}
          </span>
          {banner.hasNoteLink && (
            <a href="#menu-notes" className="flex items-center gap-1 font-medium whitespace-nowrap hover:underline">
              {t("banner.noteLink")}
              <ArrowRight className="size-4" />
            </a>
          )}
        </div>
      )}
      {withCustomer && liveUrl && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-3 text-sm">
          <span className="text-muted-foreground">{t("link.customerLink")}</span>
          <code className="max-w-full truncate rounded bg-muted px-2 py-1 text-xs">{liveUrl}</code>
          <CopyButton value={liveUrl} label={t("link.copy")} size="md" />
          <WhatsAppLink to={whatsapp} link={liveUrl} purpose="approval" />
        </div>
      )}
      {(status === "CUSTOMER_APPROVED" || status === "FINAL_LOCKED") && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-3 text-sm" data-testid="venue-details-status">
          <span className="font-medium">{t("venue.label")}</span>
          {venueDetailsSubmittedAt ? (
            <Badge variant="success">{t("venue.received", { date: formatDateTime(new Date(venueDetailsSubmittedAt), locale) })}</Badge>
          ) : (
            <>
              <Badge variant="warning">{t("venue.waiting")}</Badge>
              {liveUrl && (
                <>
                  <code className="max-w-full truncate rounded bg-muted px-2 py-1 text-xs">{liveUrl}</code>
                  <CopyButton value={liveUrl} label={t("link.copy")} size="md" />
                  <WhatsAppLink to={whatsapp} link={liveUrl} purpose="venue" />
                </>
              )}
            </>
          )}
        </div>
      )}
      {status === "FINAL_LOCKED" && lockedAt && (
        <div className="rounded-xl border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
          {t("venue.locked", { date: formatDateTime(lockedAt, locale) })}
        </div>
      )}
    </>
  );
}
