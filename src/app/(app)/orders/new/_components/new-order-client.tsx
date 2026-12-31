"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { usesWhatsApp } from "@platterly/contract/country";
import { useCountry } from "@/lib/country/use-country";
import type { OrderTaxSetup } from "@/modules/orders/order-tax";
import { OrderForm } from "../../_components/order-form";
import { createOrderAction, createOrderAndNotifyAction } from "../../actions";

interface NewOrderClientProps {
  customers: { id: string; name: string; phone: string; email: string | null }[];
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
  header: React.ReactNode;
  /** The viewer may see prices (Sensitive data: orderPrices). See OrderForm. */
  showPrices: boolean;
  tax?: OrderTaxSetup;
}

export function NewOrderClient({ customers, eventTypes, menus, header, showPrices, tax }: NewOrderClientProps) {
  const router = useRouter();
  const t = useTranslations("orders.new");
  // No Platterly WhatsApp in the US or Canada (W8 Task 5).
  const whatsapp = usesWhatsApp(useCountry());

  return (
    <OrderForm
      header={header}
      customers={customers}
      eventTypes={eventTypes}
      menus={menus}
      showPrices={showPrices}
      tax={tax}
      submitLabel={t("save")}
      onSubmit={createOrderAction}
      onSubmitAndNotify={whatsapp ? createOrderAndNotifyAction : undefined}
      onSuccess={() => router.push("/orders")}
    />
  );
}
