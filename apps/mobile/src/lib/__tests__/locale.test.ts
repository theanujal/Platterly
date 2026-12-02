import { LOCALES } from "../../../../../packages/messages/index";
import { pickLocale } from "../locale";

describe("the language the app shows", () => {
  it("uses the person's saved pick (the one the web saves too)", () => {
    expect(pickLocale("ta", ["hi", "en"], LOCALES)).toBe("ta");
  });
  it("with nothing saved, uses the phone's first language Caterly has", () => {
    expect(pickLocale(null, ["fr", "ml", "hi"], LOCALES)).toBe("ml");
    expect(pickLocale(undefined, [null, "kn"], LOCALES)).toBe("kn");
  });
  it("falls back to English when neither is offered", () => {
    expect(pickLocale(null, ["fr", "de"], LOCALES)).toBe("en");
    expect(pickLocale("klingon", [], LOCALES)).toBe("en");
  });
  it("never shows a language the build doesn't offer (a release build offers English alone)", () => {
    expect(pickLocale("ta", ["ml"], ["en"])).toBe("en");
  });
});
