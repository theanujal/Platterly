import { router } from "expo-router";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui";
import { useAuth } from "@/lib/auth";

/** Opens an order's staff (#136) from the order page or the prep sheet, for roles that may see staffing. */
export function StaffButton({ eventId }: { eventId: string | null }) {
  const { state } = useAuth();
  const t = useTranslations("mobile.staffing");
  if (!eventId || state.status !== "signedIn" || !state.me.can.staffing) return null;
  return <Button label={t("open")} onPress={() => router.push(`/staffing/${eventId}`)} secondary />;
}
