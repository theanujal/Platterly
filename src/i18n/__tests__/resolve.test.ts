import { describe, expect, it } from "vitest";
import { LOCALES } from "@platterly/messages";
import { resolveLocale } from "@/i18n/resolve";

const none = { saved: null, cookie: undefined, acceptLanguage: null };

describe("resolveLocale", () => {
  it("uses the saved choice before the cookie", () => {
    expect(resolveLocale({ ...none, saved: "ta", cookie: "hi" }, LOCALES)).toBe("ta");
  });

  it("uses the cookie when nothing is saved", () => {
    expect(resolveLocale({ ...none, cookie: "hi" }, LOCALES)).toBe("hi");
  });

  it("uses the browser's best language when there is no saved choice or cookie", () => {
    expect(resolveLocale({ ...none, acceptLanguage: "ml-IN,ml;q=0.9,en;q=0.8" }, LOCALES)).toBe("ml");
    expect(resolveLocale({ ...none, acceptLanguage: "fr;q=0.9,kn;q=0.95" }, LOCALES)).toBe("kn");
  });

  it("falls back to English for unknown or broken headers", () => {
    expect(resolveLocale({ ...none, acceptLanguage: "fr-FR,de" }, LOCALES)).toBe("en");
    for (const header of ["*", "", null, "xx;q=abc", ";;,", "ta;q=0"]) expect(resolveLocale({ ...none, acceptLanguage: header }, LOCALES)).toBe("en");
  });

  it("never serves a language that is not allowed", () => {
    expect(resolveLocale({ saved: "te", cookie: "ta", acceptLanguage: "hi" }, ["en"])).toBe("en");
  });

  it("ignores a cookie or saved value that is not a language", () => {
    expect(resolveLocale({ ...none, saved: "zz", cookie: "zz", acceptLanguage: "te" }, LOCALES)).toBe("te");
  });
});

describe("localeForRequest", () => {
  it("does no session or header work when only one language is offered (the live site in L0)", async () => {
    const { localeForRequest } = await import("@/i18n/resolve");
    let reads = 0;
    const read = async () => {
      reads++;
      return { saved: "ta", cookie: "ta", acceptLanguage: "ta" };
    };
    expect(await localeForRequest(["en"], read)).toBe("en");
    expect(reads).toBe(0);
    expect(await localeForRequest(LOCALES, read)).toBe("ta");
    expect(reads).toBe(1);
  });
});
