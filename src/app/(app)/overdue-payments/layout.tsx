import { AreaIntl } from "@/i18n/area-intl";
import { INVOICES_NAMESPACES } from "../invoices/invoices-namespaces";

export default function OverduePaymentsLayout({ children }: { children: React.ReactNode }) {
  return <AreaIntl namespaces={INVOICES_NAMESPACES}>{children}</AreaIntl>;
}
