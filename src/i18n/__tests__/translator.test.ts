import { describe, expect, it } from "vitest";
import { fallbackFrom, type Tree } from "@platterly/messages";
import en from "../../../packages/messages/en.json";
import { translatorFor } from "../translator";

describe("fallbackFrom (the one English fallback request.ts and translatorFor share)", () => {
  const fallback = fallbackFrom({ a: { b: "Text B" }, top: "Top" });

  it("gives the text at namespace.key, or at a bare key", () => {
    expect(fallback({ namespace: "a", key: "b" })).toBe("Text B");
    expect(fallback({ key: "top" })).toBe("Top");
    expect(fallback({ key: "a.b" })).toBe("Text B");
  });

  it("gives the path when the text is missing or is a group, never a blank", () => {
    expect(fallback({ namespace: "a", key: "nope" })).toBe("a.nope");
    expect(fallback({ key: "a" })).toBe("a");
  });
});

describe("translatorFor", () => {
  it("builds each language once and reuses it (a push to many people must not re-merge the catalog per person)", () => {
    expect(translatorFor("hi")).toBe(translatorFor("hi"));
    expect(translatorFor("en")).toBe(translatorFor("en"));
    expect(translatorFor("hi")).not.toBe(translatorFor("ta"));
  });

  it("a key no catalog has comes back as its path", () => {
    expect(translatorFor("hi")("nowhere.at.all")).toBe("nowhere.at.all");
  });

  it("a message that cannot be formatted (missing argument) comes back as the English text", () => {
    expect(translatorFor("hi")("notifications.orderNew.message")).toBe((en as Tree & { notifications: { orderNew: { message: string } } }).notifications.orderNew.message);
  });
});
