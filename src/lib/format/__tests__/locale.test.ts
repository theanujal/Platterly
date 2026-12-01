import { describe, expect, it } from "vitest";
import { intlLocale } from "@/lib/format/locale";
import { formatInr } from "@/lib/format-currency";

describe("intlLocale", () => {
  it("formats every language as its Indian variant", () => {
    expect(intlLocale("en")).toBe("en-IN");
    expect(intlLocale("hi")).toBe("hi-IN");
  });
});

describe("formatInr", () => {
  it("keeps today's English output when no locale is passed", () => {
    expect(formatInr(125000)).toBe("₹1,25,000.00");
  });

  it("formats in the chosen language with Indian grouping", () => {
    const text = formatInr(125000, "ta");
    expect(text).toContain("₹");
    expect(text).toContain("1,25,000");
  });
});
