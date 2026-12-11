import { useMemo } from "react";
import { useLocale, useTranslations } from "use-intl";
import { useFormatter } from "./format";
import { serverLabels, type Translate } from "./server-labels";

/** `serverLabels` for the current language (see server-labels.ts). */
export function useServerLabels() {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  return useMemo(() => serverLabels(t as unknown as Translate, format, locale), [t, format, locale]);
}
