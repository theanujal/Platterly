"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { LANGUAGE_NAMES, type Locale } from "@platterly/messages";
import { setLocaleAction } from "@/app/(app)/actions";
import { cn } from "cn";

/**
 * The language choice in the account drawer (languages plan, Part B). Each language is listed in its own script and applies at once.
 * Nothing shows while only one language is offered, which is the live site until a translation is ready.
 */
export function LanguageMenu({ current, options }: { current: Locale; options: readonly Locale[] }) {
  const router = useRouter();
  const t = useTranslations("shell.language");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (options.length < 2) return null;

  const pick = (locale: Locale) =>
    startTransition(async () => {
      setError(null);
      const result = await setLocaleAction(locale);
      if (result.ok) router.refresh();
      else setError(result.error);
    });

  return (
    <section className="flex flex-col gap-3 border-t border-border px-6 py-5" aria-label={t("title")}>
      <h2 className="text-sm font-semibold">{t("title")}</h2>
      <div role="radiogroup" aria-label={t("title")} className="flex flex-wrap gap-2">
        {options.map((locale) => (
          <button
            key={locale}
            type="button"
            role="radio"
            lang={locale}
            aria-checked={locale === current}
            disabled={pending}
            onClick={() => locale !== current && pick(locale)}
            className={cn(
              "min-h-9 cursor-pointer rounded-full border border-border px-3 text-sm transition-colors hover:bg-muted disabled:opacity-60",
              locale === current && "border-primary bg-primary/10 font-semibold text-primary",
            )}
          >
            {LANGUAGE_NAMES[locale]}
          </button>
        ))}
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </section>
  );
}
