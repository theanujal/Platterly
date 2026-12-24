import { describe, expect, it } from "vitest";
import { intlLocale } from "@/lib/format/locale";

describe("intlLocale", () => {
  it("formats every language as its Indian variant", () => {
    expect(intlLocale("en")).toBe("en-IN");
    expect(intlLocale("hi")).toBe("hi-IN");
  });
});
