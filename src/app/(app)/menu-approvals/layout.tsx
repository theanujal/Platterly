import { AreaIntl } from "@/i18n/area-intl";
import { MENU_APPROVALS_NAMESPACES } from "./menu-approvals-namespaces";

export default function MenuApprovalsLayout({ children }: { children: React.ReactNode }) {
  return <AreaIntl namespaces={MENU_APPROVALS_NAMESPACES}>{children}</AreaIntl>;
}
