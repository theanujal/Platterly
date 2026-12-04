import { AreaIntl } from "@/i18n/area-intl";
import { KITCHEN_NAMESPACES } from "./kitchen-namespaces";

export default function KitchenDashboardLayout({ children }: { children: React.ReactNode }) {
  return <AreaIntl namespaces={KITCHEN_NAMESPACES}>{children}</AreaIntl>;
}
