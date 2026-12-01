import { describe, expect, it } from "vitest";
import { checkCatalogs } from "../check.mjs";

describe("checkCatalogs", () => {
  it("passes a valid English catalog", () => {
    expect(checkCatalogs({ en: { a: { b: "Hi {name}" } } })).toEqual({ errors: [], missing: {} });
  });

  it("fails a message that is not valid ICU", () => {
    const { errors } = checkCatalogs({ en: { a: "{count, plural, one {#}" } });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("en");
    expect(errors[0]).toContain("a");
  });

  it("fails a translated key that English does not have", () => {
    const { errors } = checkCatalogs({ en: { a: "x" }, te: { a: "y", z: "q" } });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("te");
    expect(errors[0]).toContain("z");
  });

  it("fails a translation that renames an argument", () => {
    const { errors } = checkCatalogs({ en: { a: "{count} left" }, ta: { a: "{cnt} left" } });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("ta");
    expect(errors[0]).toContain("a");
  });

  it("fails a translation that drops a plural or a number format", () => {
    const plural = checkCatalogs({ en: { a: "{n, plural, one {# item} other {# items}}" }, ta: { a: "{n} items" } });
    expect(plural.errors).toHaveLength(1);
    expect(plural.errors[0]).toContain("ta");
    const money = checkCatalogs({ en: { a: "{amount, number, ::currency/INR}" }, hi: { a: "{amount}" } });
    expect(money.errors).toHaveLength(1);
    expect(money.errors[0]).toContain("hi");
  });

  it("accepts a translation that keeps each argument's kind", () => {
    expect(checkCatalogs({ en: { a: "{n, plural, one {# item} other {# items}} for {name}" }, ml: { a: "{name}: {n, plural, other {# എണ്ണം}}" } }).errors).toEqual([]);
  });

  it("only reports a missing translation", () => {
    expect(checkCatalogs({ en: { a: "x", b: "y" }, hi: { a: "z" } })).toEqual({ errors: [], missing: { hi: ["b"] } });
  });

  it("fails without an English catalog", () => {
    const { errors } = checkCatalogs({ te: {} });
    expect(errors.some((e) => e.includes("en"))).toBe(true);
  });

  it("fails a file that is not one of the 6 languages", () => {
    const { errors } = checkCatalogs({ en: {}, fr: {} });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("fr");
  });
});
