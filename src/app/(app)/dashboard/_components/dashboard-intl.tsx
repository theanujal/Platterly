import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { clientMessages } from "@/i18n/client-messages";

/**
 * Gives the Dashboard's client components their own text (`dashboard.*`) on top of the shared client messages. Only this page carries it,
 * so no other page's payload grows. The messages are already laid over English, so a key a language lacks shows English.
 */
export async function DashboardIntl({ children }: { children: React.ReactNode }) {
  const all = await getMessages();
  return <NextIntlClientProvider messages={{ ...clientMessages(all), dashboard: all.dashboard }}>{children}</NextIntlClientProvider>;
}
