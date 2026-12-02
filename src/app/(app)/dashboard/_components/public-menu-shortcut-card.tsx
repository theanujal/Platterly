import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { QrCode, ExternalLink, Settings, Download } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { IconTip } from "@/components/ui/icon-tip";
import { canonicalUrl, withSrc } from "@/lib/seo/canonical";
import { generateQrCodeDataUrl } from "@/lib/secure-access/qr";
import { CopyButton } from "@/components/ui/copy-button";
import { WhatsAppIcon } from "@/components/icons/whatsapp-icon";
import { DashboardCardHeader } from "./dashboard-card-header";

interface PublicMenuShortcutCardProps {
  slug: string;
  /** 0 = the caterer hasn't claimed a real public link yet (still the auto-generated placeholder). */
  slugChangeCount: number;
}

// AJ, 2026-09-14 — the placeholder slug generated at signup must never be
// presented as if it's already a live, shareable link. Show nothing but a
// claim prompt until `slugChangeCount` proves the caterer has actually set
// one (Chunk 8's `getPublishedTenantBySlug` uses the same signal to decide
// whether `/{slug}` actually resolves); only then render the real link and
// a real QR code.
// 2026-10-10: stacked (QR on top, link and actions below) so it fits a quarter-width dashboard column.
export async function PublicMenuShortcutCard({ slug, slugChangeCount }: PublicMenuShortcutCardProps) {
  const t = await getTranslations("dashboard.publicMenu");
  const claimed = slugChangeCount > 0;
  const url = claimed ? canonicalUrl(`/${slug}`) : null;
  const qrDataUrl = url ? await generateQrCodeDataUrl(withSrc(url, "qr")) : null;

  return (
    <Card className="h-full">
      <DashboardCardHeader icon={QrCode} title={t("title")} colorClassName="bg-primary/10 text-primary" />
      <CardContent className="flex flex-col items-center gap-3 text-center">
        {claimed && url ? (
          <>
            <p className="text-xs font-medium text-muted-foreground">{t("scan")}</p>
            {qrDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrDataUrl} alt={t("qrAlt")} className="size-36 shrink-0 rounded-lg border border-border p-1.5" data-testid="public-menu-qr" />
            )}
            <p className="w-full min-w-0 truncate text-sm text-muted-foreground">{url}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <IconTip label={t("view")}>
                <Button variant="outline" size="icon-sm" aria-label={t("view")} render={<a href={url} target="_blank" rel="noopener" />} nativeButton={false}>
                  <ExternalLink className="size-4" />
                </Button>
              </IconTip>
              <CopyButton value={url} label={t("copy")} iconOnly />
              {qrDataUrl && (
                <IconTip label={t("download")}>
                  <Button variant="outline" size="icon-sm" aria-label={t("download")} render={<a href={qrDataUrl} download="public-menu-qr.png" />} nativeButton={false}>
                    <Download className="size-4" />
                  </Button>
                </IconTip>
              )}
              <IconTip label={t("whatsapp")}>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label={t("whatsapp")}
                  render={
                    <a href={`https://wa.me/?text=${encodeURIComponent(`Check out our menu and book with us: ${withSrc(url, "whatsapp")}`)}`} target="_blank" rel="noopener" />
                  }
                  nativeButton={false}
                >
                  <WhatsAppIcon className="size-4 text-emerald-600" />
                </Button>
              </IconTip>
              <IconTip label={t("manage")}>
                <Button variant="outline" size="icon-sm" aria-label={t("manage")} render={<Link href="/settings/integration/public-menu-link" />} nativeButton={false}>
                  <Settings className="size-4" />
                </Button>
              </IconTip>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t("notSet")}</p>
            <Button variant="outline" size="md" render={<Link href="/settings/integration/public-menu-link" />} nativeButton={false}>
              {t("set")}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
