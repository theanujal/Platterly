import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { notFound } from "next/navigation";
import { requireActiveOrganization, requirePermission, hasPermission, canSee } from "@/lib/auth/require-session";
import { assertSharedOrAtMyLocation } from "@/modules/locations/active-location";
import { getPurchaseOrder, listReceipts, receivedValueOf } from "@/modules/purchasing/purchase-order";
import { isPriced, orderedValue, remainingQuantity, PO_STATUS_TONE } from "@/modules/purchasing/po-math";
import { buildPoWhatsappMessage, poChatLinks } from "@/modules/purchasing/po-whatsapp";
import { getChatChannels } from "@/lib/settings/chat-channels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { docMoney } from "@/lib/money/format";
import { PurchaseOrderActions } from "../_components/purchase-order-actions";
import { dayKeyInZone } from "@/lib/time/date-range";
import { getLocale, getTimeZone, getTranslations } from "next-intl/server";
import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("purchasing.meta");
  return { title: t("order"), robots: { index: false, follow: false } };
}

const formatDate = (d: Date | null, locale: Locale) => (d ? d.toLocaleDateString(intlLocale(locale), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—");

export default async function PurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ inventory: ["view"] }, organizationId);
  const [po, canEdit, canDelete, showCosts] = await Promise.all([getPurchaseOrder(organizationId, id), hasPermission({ inventory: ["edit"] }, organizationId), hasPermission({ inventory: ["delete"] }, organizationId), canSee("supplierCosts", organizationId)]);
  if (!po) notFound();
  const [receipts, received] = await Promise.all([listReceipts(organizationId, po.id), receivedValueOf(po.id)]);
  await assertSharedOrAtMyLocation(organizationId, session.user.id, po.kitchenId);

  const [t, tPurchasing, tStatus, tNav, locale] = await Promise.all([getTranslations("purchasing.order"), getTranslations("purchasing"), getTranslations("poStatus"), getTranslations("shell.nav"), getLocale() as Promise<Locale>]);

  const lines = po.items.map((i) => ({ id: i.id, name: i.inventory.name, unit: i.inventory.unit, quantity: Number(i.quantity), receivedQuantity: Number(i.receivedQuantity), unitCost: showCosts ? Number(i.unitCost) : 0 }));

  const money = docMoney(po.currency);
  const priced = isPriced(lines);
  // Click-to-chat for a draft: no prices, and the order only becomes "Ordered" once the person confirms they sent it.
  const message = buildPoWhatsappMessage({ supplierName: po.supplier.name, number: po.number, lines: lines.map((l) => ({ name: l.name, quantity: l.quantity, unit: l.unit })) });
  const chat = poChatLinks(po.supplier.phone, message, await getChatChannels(organizationId));

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb items={[{ label: tNav("dashboard"), href: "/dashboard" }, { label: tNav("tabs.purchasing"), href: "/purchasing" }, { label: po.number }]} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold">{po.number}</h1>
            <Badge variant={PO_STATUS_TONE[po.status]}>{tStatus(po.status)}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {t.rich("supplier", {
              name: po.supplier.name,
              link: (chunks) => (
                <Link href={`/suppliers/${po.supplier.id}`} className="font-medium text-foreground hover:underline">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" render={<a href={`/purchasing/${po.id}/pdf`} download />} nativeButton={false}>
            <Download aria-hidden />
            {tPurchasing("list.pdf")}
          </Button>
          <PurchaseOrderActions
            id={po.id}
            number={po.number}
            status={po.status}
            canEdit={canEdit}
            canDelete={canDelete}
            supplierName={po.supplier.name}
            message={message}
            waLink={chat.whatsapp}
            smsLink={chat.sms}
            hasReceipts={receipts.length > 0 || received.legacyQuantity > 0}
            orderPlacedOn={dayKeyInZone(po.createdAt, await getTimeZone())}
            receiveLines={!showCosts ? [] : lines.map((l, index) => ({ itemId: po.items[index].id, name: l.name, unit: l.unit, remaining: remainingQuantity(l), expiryRequired: po.items[index].inventory.tracksExpiry, lastCost: po.items[index].inventory.costPerUnit === null ? null : Number(po.items[index].inventory.costPerUnit) }))}
          />
        </div>
      </div>
      <Separator />

      <Card>
        <CardHeader>
          <CardTitle>{tPurchasing("items")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.item")}</TableHead>
                <TableHead>{t("columns.ordered")}</TableHead>
                <TableHead>{t("columns.received")}</TableHead>
                {priced && <TableHead>{t("columns.unitCost")}</TableHead>}
                {priced && <TableHead className="text-right">{t("columns.amount")}</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="font-medium">{l.name}</TableCell>
                  <TableCell>
                    {l.quantity} {l.unit}
                  </TableCell>
                  <TableCell>
                    {l.receivedQuantity} {l.unit}
                  </TableCell>
                  {priced && <TableCell>{money(l.unitCost)}</TableCell>}
                  {priced && <TableCell className="text-right">{money(l.quantity * l.unitCost)}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {priced && (
            <div className="mt-4 flex flex-col items-end gap-1 text-sm">
              <p>
                {t.rich("total", { amount: money(orderedValue(lines)), value: (chunks) => <span className="font-semibold">{chunks}</span> })}
              </p>
            </div>
          )}
          {!priced && <p className="mt-4 text-sm text-muted-foreground">{t(showCosts ? "notPriced" : "costsHidden")}</p>}
          {showCosts && received.value > 0 && (
            <p className="mt-2 text-right text-sm text-muted-foreground">
              {t.rich("receivedSoFar", { amount: money(received.value), value: (chunks) => <span className="font-semibold text-foreground">{chunks}</span> })}
            </p>
          )}
        </CardContent>
      </Card>

      {(receipts.length > 0 || received.legacyQuantity > 0) && (
        <Card id="receipts">
          <CardHeader>
            <CardTitle>{t("receipts")}</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("receiptColumns.receivedOn")}</TableHead>
                  <TableHead>{t("receiptColumns.item")}</TableHead>
                  <TableHead>{t("receiptColumns.quantity")}</TableHead>
                  {showCosts && <TableHead>{t("receiptColumns.unitCost")}</TableHead>}
                  <TableHead>{t("receiptColumns.expiry")}</TableHead>
                  <TableHead>{t("receiptColumns.lot")}</TableHead>
                  <TableHead>{t("receiptColumns.invoice")}</TableHead>
                  <TableHead>{t("receiptColumns.notes")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {receipts.flatMap((r) =>
                  r.lines.map((l, index) => (
                    <TableRow key={l.id}>
                      <TableCell>{index === 0 ? formatDate(r.receivedDate, locale) : ""}</TableCell>
                      <TableCell className="font-medium">{l.name}</TableCell>
                      <TableCell>
                        {l.quantity} {l.unit}
                      </TableCell>
                      {showCosts && <TableCell>{money(l.unitCost)}</TableCell>}
                      <TableCell>{formatDate(l.expiryDate, locale)}</TableCell>
                      <TableCell>{l.lotNumber ?? "—"}</TableCell>
                      <TableCell>{index === 0 ? (r.invoiceNumber ?? "—") : ""}</TableCell>
                      <TableCell className="max-w-64 text-xs whitespace-normal text-muted-foreground">
                        {[showCosts && l.costNote ? t("receiptFree", { note: l.costNote }) : null, l.extraQuantity > 0 ? t("receiptExtra", { quantity: String(l.extraQuantity), unit: l.unit, reason: l.extraReason ?? "" }) : null].filter(Boolean).join(" · ") || "—"}
                      </TableCell>
                    </TableRow>
                  )),
                )}
              </TableBody>
            </Table>
            {received.legacyQuantity > 0 && <p className="mt-3 text-sm text-muted-foreground">{t("legacy", { quantity: String(received.legacyQuantity) })}</p>}
          </CardContent>
        </Card>
      )}

      {po.notes && (
        <Card>
          <CardHeader>
            <CardTitle>{tPurchasing("notes")}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm whitespace-pre-wrap">{po.notes}</CardContent>
        </Card>
      )}
    </div>
  );
}
