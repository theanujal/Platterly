import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { areaMessages } from "@/i18n/client-messages";

/**
 * Gives one area's client components their own text (e.g. `dashboard.*`, `orders.*`) on top of the shared client messages. Only that
 * area's pages carry it, so no other page's payload grows. The messages are already laid over English, so a key a language lacks shows English.
 */
export async function AreaIntl({ namespaces, children }: { namespaces: readonly string[]; children: React.ReactNode }) {
  return <NextIntlClientProvider messages={areaMessages(await getMessages(), namespaces)}>{children}</NextIntlClientProvider>;
}
