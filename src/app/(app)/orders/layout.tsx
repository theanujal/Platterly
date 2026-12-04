import { AreaIntl } from "@/i18n/area-intl";
import { ORDERS_NAMESPACES } from "./orders-namespaces";

export default function OrdersLayout({ children }: { children: React.ReactNode }) {
  return <AreaIntl namespaces={ORDERS_NAMESPACES}>{children}</AreaIntl>;
}
