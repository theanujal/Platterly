import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";

// Rendered when `forbidden()` is called (require-session.ts): signed in, but this account's
// role can't open the page, or the account is disabled.
export default async function Forbidden() {
  const t = await getTranslations("pages.forbidden");
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-xl font-semibold text-gray-900">{t("title")}</h1>
      <p className="max-w-sm text-sm text-gray-600">
        {t("body")}
      </p>
      <Link href="/dashboard" className={buttonVariants()}>
        {t("back")}
      </Link>
    </main>
  );
}
