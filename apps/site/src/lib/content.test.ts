import { describe, expect, it } from "vitest";
import { withIndiaCode } from "./content";

describe("withIndiaCode", () => {
  it("adds +91 to a bare 10-digit Indian mobile number, so tel: and wa.me links reach it", () => {
    expect(withIndiaCode("7624964646")).toBe("+91 7624964646");
    expect(withIndiaCode(" 76249 64646 ")).toBe("+91 7624964646");
  });

  it("leaves a number that already has a country code, and an empty field, as they are", () => {
    expect(withIndiaCode("+91 7624964646")).toBe("+91 7624964646");
    expect(withIndiaCode("+44 20 7946 0958")).toBe("+44 20 7946 0958");
    expect(withIndiaCode("")).toBe("");
  });
});
