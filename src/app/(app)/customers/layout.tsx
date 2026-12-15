import { AreaIntl } from "@/i18n/area-intl";
import { CUSTOMERS_NAMESPACES } from "./customers-namespaces";

export default function CustomersLayout({ children }: { children: React.ReactNode }) {
  return <AreaIntl namespaces={CUSTOMERS_NAMESPACES}>{children}</AreaIntl>;
}
