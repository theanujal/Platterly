import { AreaIntl } from "@/i18n/area-intl";
import { INVENTORY_NAMESPACES } from "../inventory/inventory-namespaces";

/** The supplier form opens the New Inventory Item form, which reads the inventory text. */
export default function SuppliersLayout({ children }: { children: React.ReactNode }) {
  return <AreaIntl namespaces={INVENTORY_NAMESPACES}>{children}</AreaIntl>;
}
