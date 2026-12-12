import { AreaIntl } from "@/i18n/area-intl";
import { QUOTATION_PLANNER_NAMESPACES } from "./quotations-namespaces";

export default function QuotationsLayout({ children }: { children: React.ReactNode }) {
  return <AreaIntl namespaces={QUOTATION_PLANNER_NAMESPACES}>{children}</AreaIntl>;
}
