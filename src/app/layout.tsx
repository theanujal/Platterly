import type { Metadata } from "next";
import { DM_Sans, Geist_Mono, Noto_Sans_Devanagari, Noto_Sans_Kannada, Noto_Sans_Malayalam, Noto_Sans_Tamil, Noto_Sans_Telugu } from "next/font/google";
import { isLocale, type Locale } from "@platterly/messages";
import { Agentation } from "agentation";
import { getLocale } from "next-intl/server";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NoWheelNumberInputs } from "@/components/ui/no-wheel-number-inputs";
import "./globals.css";

const dmSans = DM_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Indic scripts (DM Sans has none). Latin text and digits stay in DM Sans; only the chosen language's script falls through to its Noto
// family, and only that one is put on the page, so an English page downloads nothing new (preload off, the browser fetches a face on use).
// next/font needs literal options in each call (no shared object).
const notoTelugu = Noto_Sans_Telugu({ variable: "--font-script", preload: false, display: "swap", subsets: ["telugu"] });
const notoKannada = Noto_Sans_Kannada({ variable: "--font-script", preload: false, display: "swap", subsets: ["kannada"] });
const notoTamil = Noto_Sans_Tamil({ variable: "--font-script", preload: false, display: "swap", subsets: ["tamil"] });
const notoMalayalam = Noto_Sans_Malayalam({ variable: "--font-script", preload: false, display: "swap", subsets: ["malayalam"] });
const notoDevanagari = Noto_Sans_Devanagari({ variable: "--font-script", preload: false, display: "swap", subsets: ["devanagari"] });
const SCRIPT_FONT: Record<Locale, string> = { en: "", te: notoTelugu.variable, kn: notoKannada.variable, ta: notoTamil.variable, ml: notoMalayalam.variable, hi: notoDevanagari.variable };

export const metadata: Metadata = {
  title: "Caterly by Platterly",
  description: "Run your catering business from enquiry to event: customers, menus, orders, kitchen and payments in one place.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  return (
    <html
      lang={locale}
      className={`${dmSans.variable} ${geistMono.variable} ${isLocale(locale) ? SCRIPT_FONT[locale] : ""} h-full antialiased`}
    >
      {/* suppressHydrationWarning: some browser extensions (e.g. ColorZilla)
          inject attributes like cz-shortcut-listen onto <body> before React
          hydrates — a real mismatch there is unavoidable and not a bug in
          this app. Scoped to this element only, not deep-tree suppression. */}
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        {/* No NextIntlClientProvider yet: nothing in the browser translates in L0, and it would add ~10 KB gzipped to every page. Add it with
            L1's first client `useTranslations`, without the app-only `mobile.*` keys and with an English getMessageFallback. */}
        <TooltipProvider>{children}</TooltipProvider>
        <NoWheelNumberInputs />
        {process.env.NODE_ENV !== "production" && <Agentation />}
      </body>
    </html>
  );
}
