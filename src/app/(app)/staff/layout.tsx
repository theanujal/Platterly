import { AreaIntl } from "@/i18n/area-intl";
import { STAFF_NAMESPACES } from "./staff-namespaces";

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return <AreaIntl namespaces={STAFF_NAMESPACES}>{children}</AreaIntl>;
}
