"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { QuotationForm } from "../../_components/quotation-form";
import { createQuotationAction } from "../../actions";

interface NewQuotationClientProps {
  customers: { id: string; name: string; phone: string }[];
  eventTypes: { id: string; name: string }[];
  menus: {
    id: string;
    name: string;
    menuType: "VEGETARIAN" | "NON_VEGETARIAN";
    price: number;
    childUnder5Chargeable: boolean;
    childUnder5Price: number | null;
    child5To10PricingType: "PERCENTAGE" | "FIXED";
    child5To10PriceValue: number | null;
  }[];
  canBypassDateRestriction: boolean;
  /** Whether the viewer may see prices (Sensitive data: orderPrices). */
  showPrices: boolean;
  header: React.ReactNode;
}

export function NewQuotationClient({ customers, eventTypes, menus, canBypassDateRestriction, showPrices, header }: NewQuotationClientProps) {
  const router = useRouter();
  const t = useTranslations("quotations.list");

  return (
    <QuotationForm
      header={header}
      customers={customers}
      eventTypes={eventTypes}
      menus={menus}
      canBypassDateRestriction={canBypassDateRestriction}
      showPrices={showPrices}
      submitLabel={t("create")}
      onSubmit={createQuotationAction}
      onSuccess={() => router.push("/quotations")}
    />
  );
}
