import { AreaIntl } from "@/i18n/area-intl";
import { QUOTATIONS_NAMESPACES } from "./quotations-namespaces";

export default function QuotationsLayout({ children }: { children: React.ReactNode }) {
  return <AreaIntl namespaces={QUOTATIONS_NAMESPACES}>{children}</AreaIntl>;
}
