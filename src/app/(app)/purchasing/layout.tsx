import { AreaIntl } from "@/i18n/area-intl";
import { PURCHASING_NAMESPACES } from "../inventory/inventory-namespaces";

export default function PurchasingLayout({ children }: { children: React.ReactNode }) {
  return <AreaIntl namespaces={PURCHASING_NAMESPACES}>{children}</AreaIntl>;
}
