import { AreaIntl } from "@/i18n/area-intl";
import { INVENTORY_NAMESPACES } from "./inventory-namespaces";

export default function InventoryLayout({ children }: { children: React.ReactNode }) {
  return <AreaIntl namespaces={INVENTORY_NAMESPACES}>{children}</AreaIntl>;
}
