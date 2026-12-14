import { describe, expect, it } from "vitest";
import { invitedFromQuery, planFromQuery, signUpFirst } from "../sign-up-origin";

// What a product's sign-up link can add to the provider-signed address (the provider signs every part, so the person cannot add or change these).
describe("sign-up link extras", () => {
  it("an invitation link carries invite=1; anything else is not an invitation", () => {
    expect(invitedFromQuery("client_id=caterly&invite=1&sig=x")).toBe(true);
    expect(invitedFromQuery("client_id=caterly&invite=0")).toBe(false);
    expect(invitedFromQuery("client_id=caterly&invite=true")).toBe(false);
    expect(invitedFromQuery("client_id=caterly")).toBe(false);
  });
  it("a plan still needs a code and a billing interval", () => {
    expect(planFromQuery("plan=premium&interval=ANNUAL")).toEqual({ code: "premium", interval: "ANNUAL" });
    expect(planFromQuery("plan=premium")).toBeNull();
  });
  // #178: a product's sign-up or paid-plan button opens the sign-up page first, with the same signed query; a person sent back to sign-in on purpose stays there.
  it("screen_hint=signup sends the sign-in page on to sign-up once, with every part of the query kept", () => {
    expect(signUpFirst({ client_id: "caterly", screen_hint: "signup", ba_param: ["client_id", "screen_hint"], sig: "x" })).toBe(
      "/sign-up?client_id=caterly&screen_hint=signup&ba_param=client_id&ba_param=screen_hint&sig=x",
    );
    expect(signUpFirst({ client_id: "caterly", screen_hint: "signup", sig: "x", stay: "1" })).toBeNull();
    expect(signUpFirst({ client_id: "caterly", sig: "x" })).toBeNull();
    expect(signUpFirst({ client_id: "caterly", screen_hint: "login", sig: "x" })).toBeNull();
  });
});
