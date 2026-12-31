import type { Metadata } from "next";
import { parseCustomCharges } from "@/modules/orders/custom-charges";
import { storedGuestNeeds } from "@/modules/allergens/guest-needs";
import { needRows } from "@/modules/allergens/need-state";
import { parseTaxLines } from "@platterly/contract/tax";
import { taxRows } from "@/modules/orders/order-tax";
import { orderTaxSetup } from "@/modules/payments/tax-settings";
import { notFound } from "next/navigation";
import { requireActiveOrganization, requirePermission, hasPermission, sensitiveAccess } from "@/lib/auth/require-session";
import { menuOptionsFor } from "@/modules/roles/redact";
import { getQuotation, getOrIssueQuotationLink } from "@/modules/quotations/quotation";
import { listCustomers } from "@/modules/customers/customer";
import { listEventTypes } from "@/modules/events/event-type";
import { listMenus } from "@/modules/menus/menu";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/ui/copy-button";
import { Button } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/icons/whatsapp-icon";
import { MessageSquare } from "lucide-react";
import { prisma } from "@/lib/db";
import { messageLinks } from "@/lib/chat-links";
import { getChatChannels } from "@/lib/settings/chat-channels";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { EditQuotationClient } from "./_components/edit-quotation-client";
import { QuotationStatusActions } from "./_components/quotation-status-actions";
import type { QuotationFormValues } from "../_components/quotation-form";
import type { QuotationStatus } from "@/generated/prisma/enums";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("quotations.meta");
  return { title: t("detail"), robots: { index: false, follow: false } };
}

const STATUS_VARIANT: Record<QuotationStatus, "neutral" | "info" | "warning" | "success" | "danger"> = {
  DRAFT: "neutral",
  SENT: "info",
  VIEWED: "info",
  CHANGES_REQUESTED: "warning",
  ACCEPTED: "success",
  REJECTED: "danger",
  EXPIRED: "neutral",
};

function toDateInputValue(date: Date | null) {
  return date ? date.toISOString().slice(0, 10) : "";
}

export default async function QuotationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ quotations: ["edit"] }, organizationId);
  const [quotation, customers, eventTypes, menus, canBypassDateRestriction, prices] = await Promise.all([
    getQuotation(organizationId, id),
    listCustomers(organizationId),
    listEventTypes(organizationId),
    listMenus(organizationId),
    hasPermission({ orders: ["bypass_date_restriction"] }, organizationId),
    sensitiveAccess(organizationId),
  ]);
  const showPrices = prices.orderPrices;
  if (!quotation) notFound();
  const t = await getTranslations();
  const tax = showPrices ? await orderTaxSetup(organizationId, quotation) : undefined;

  // The customer link opens the priced quotation, so it is a commercial document: shown only with that right (AJ, 2026-10-17).
  const shareableLink = quotation.status !== "DRAFT" && prices.commercialDocuments ? await getOrIssueQuotationLink(organizationId, id) : null;
  const kitchenName = shareableLink ? (await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true } })).name : "";
  // The kitchen's chat buttons (W8): WhatsApp as before, and/or a text message.
  const chatHrefs = shareableLink
    ? messageLinks(quotation.customer.phone, await getChatChannels(organizationId), `Hi ${quotation.customer.name}, this is ${kitchenName}. Here is your quotation. Please review it and let us know: ${shareableLink}`)
    : [];

  const initialValues: QuotationFormValues = {
    customerId: quotation.customerId,
    eventTypeId: quotation.eventTypeId ?? "",
    menuPreference: quotation.menuPreference ?? "",
    orderKind: quotation.orderKind,
    eventStartDate: toDateInputValue(quotation.eventStartDate),
    eventEndDate: toDateInputValue(quotation.eventEndDate),
    venue: quotation.venue ?? "",
    eventAddress: quotation.eventAddress ?? "",
    adultCount: quotation.adultCount?.toString() ?? "",
    childBelow5Count: quotation.childBelow5Count?.toString() ?? "",
    child5To10Count: quotation.child5To10Count?.toString() ?? "",
    totalParticipants: quotation.totalParticipants?.toString() ?? "",
    pricingMethod: quotation.pricingMethod,
    individualChildBelow5Rate: showPrices ? quotation.individualChildBelow5Rate?.toString() ?? "" : "",
    individualChildBelow5PricingType: quotation.individualChildBelow5PricingType ?? "FIXED",
    individualChild5To10Rate: showPrices ? quotation.individualChild5To10Rate?.toString() ?? "" : "",
    individualChild5To10PricingType: quotation.individualChild5To10PricingType ?? "FIXED",
    individualPricingEnabled: quotation.individualPricingEnabled,
    validUntil: toDateInputValue(quotation.validUntil),
    terms: quotation.terms ?? "",
    notes: quotation.notes ?? "",
    guestNeeds: needRows(storedGuestNeeds(quotation.guestNeeds)),
    discount: !showPrices ? "0" : quotation.discountMode === "PERCENTAGE" ? quotation.discountRate.toString() : quotation.discount.toString(),
    discountMode: quotation.discountMode,
    transportationCost: !showPrices ? "0" : quotation.transportationMode === "PERCENTAGE" ? quotation.transportationRate.toString() : quotation.transportationCost.toString(),
    transportationMode: quotation.transportationMode,
    otherCharges: !showPrices ? "0" : quotation.otherChargesMode === "PERCENTAGE" ? quotation.otherChargesRate.toString() : quotation.otherCharges.toString(),
    otherChargesMode: quotation.otherChargesMode,
    customCharges: (!showPrices ? [] : parseCustomCharges(quotation.customCharges)).map((c) => (c.mode === "PERCENTAGE" ? { label: c.label, amount: String(c.rate ?? 0), mode: "PERCENTAGE" as const } : { label: c.label, amount: c.amount.toString(), mode: "FIXED" as const })),
    tax: tax ? taxRows(parseTaxLines(quotation.taxLines), tax.india) : [],
    taxOff: quotation.taxOff,
    mealPlanEntries: quotation.mealPlanEntries.map((entry) => ({
      date: toDateInputValue(entry.date),
      mealType: entry.mealType,
      price: showPrices ? entry.price?.toString() ?? "" : "",
      menuId: entry.menuId ?? "",
      items: entry.items.map((item) => ({
        key: item.id,
        itemType: item.itemType === "ADD_ON" ? ("ADD_ON" as const) : ("MENU_ITEM" as const),
        catalogId: (item.itemType === "ADD_ON" ? item.addOnId : item.menuItemId) ?? "",
        name: item.name,
        unitPrice: showPrices ? Number(item.unitPrice) : 0,
        // Extras and per-plate add-ons were saved with a per-guest quantity.
        perGuest: item.itemType === "ADD_ON" ? item.quantity > 1 : item.isExtra,
      })),
    })),
  };

  return (
    <div className="flex flex-col gap-6 p-6 md:p-8">
      <EditQuotationClient
        quotationId={quotation.id}
        initialValues={initialValues}
        status={quotation.status}
        customerMessage={quotation.customerMessage}
        header={
          <div className="flex flex-col gap-4">
            <PageBreadcrumb items={[{ label: t("quotations.list.title"), href: "/quotations" }, { label: t("quotations.detail.breadcrumb") }]} />
            <div>
              <h1 className="text-2xl font-semibold">{t("quotations.detail.title", { name: quotation.customer.name })}</h1>
              <div className="mt-1 flex items-center gap-2">
                <Badge variant={STATUS_VARIANT[quotation.status]}>{t(`quotationStatus.${quotation.status}`)}</Badge>
              </div>
            </div>
          </div>
        }
        headerActions={<QuotationStatusActions quotationId={quotation.id} status={quotation.status} hasOrder={Boolean(quotation.order)} />}
        beforeContent={
          <>
            {shareableLink && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/30 p-3">
                <span className="text-sm text-muted-foreground">{t("quotations.detail.approvalLink")}</span>
                <a href={shareableLink} target="_blank" rel="noopener" className="min-w-0 text-sm font-medium break-all text-primary hover:underline">
                  {shareableLink}
                </a>
                <CopyButton value={shareableLink} label={t("menuApprovalReview.link.copy")} />
                {chatHrefs.map((link) =>
                  link.channel === "WHATSAPP" ? (
                    <Button key={link.channel} variant="outline" size="sm" render={<a href={link.href} target="_blank" rel="noopener noreferrer" />} nativeButton={false}>
                      <WhatsAppIcon className="size-4 text-[#128C4A]" /> {t("menuApprovalReview.link.whatsapp")}
                    </Button>
                  ) : (
                    <Button key={link.channel} variant="outline" size="sm" render={<a href={link.href} />} nativeButton={false}>
                      <MessageSquare className="size-4" /> {t("menuApprovalReview.link.sms")}
                    </Button>
                  ),
                )}
              </div>
            )}
            {quotation.customerMessage && (
              <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
                <span className="font-medium">{t("quotations.detail.customerMessage")} </span>
                {quotation.customerMessage}
              </div>
            )}
          </>
        }
        customers={customers.map((c) => ({ id: c.id, name: c.name, phone: c.phone }))}
        eventTypes={eventTypes.filter((t) => t.isActive || t.id === quotation.eventTypeId).map((t) => ({ id: t.id, name: t.name }))}
        menus={menuOptionsFor(menus.filter((m) => m.isActive), showPrices)}
        showPrices={showPrices}
        tax={tax}
        canBypassDateRestriction={canBypassDateRestriction}
      />
    </div>
  );
}
