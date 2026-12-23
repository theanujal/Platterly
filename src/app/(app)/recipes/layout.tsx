import { AreaIntl } from "@/i18n/area-intl";
import { RECIPES_NAMESPACES } from "../inventory/inventory-namespaces";

export default function RecipesLayout({ children }: { children: React.ReactNode }) {
  return <AreaIntl namespaces={RECIPES_NAMESPACES}>{children}</AreaIntl>;
}
