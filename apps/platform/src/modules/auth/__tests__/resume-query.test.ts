import { describe, expect, it } from "vitest";
import { resumeQuery } from "../resume-query";

describe("resumeQuery (#155)", () => {
  it("drops the demands a completed sign-in has met, so authorize does not ask again", () => {
    expect(resumeQuery("client_id=a&prompt=login&max_age=0&state=s&sig=x")).toBe("client_id=a&state=s&sig=x");
    expect(resumeQuery("client_id=a&prompt=create&sig=x")).toBe("client_id=a&sig=x");
  });

  it("keeps the other prompts", () => {
    expect(resumeQuery("client_id=a&prompt=login+consent&sig=x")).toBe("client_id=a&prompt=consent&sig=x");
  });

  it("leaves an ordinary sign-in query unchanged", () => {
    const q = "response_type=code&client_id=a&scope=openid+email&state=s%2F1&exp=9&sig=x%3D";
    expect(resumeQuery(q)).toBe(q);
  });
});
