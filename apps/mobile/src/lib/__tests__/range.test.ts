import { rangeParams } from "../range";

describe("the range a finance or report screen asks for", () => {
  it("sends a preset as ?range=", () => {
    expect(rangeParams({ range: "all" })).toBe("range=all");
    expect(rangeParams({ range: "this-fy" })).toBe("range=this-fy");
  });
  it("sends a custom range as ?from=&to=", () => {
    expect(rangeParams({ from: "2026-11-01", to: "2026-11-30" })).toBe("from=2026-11-01&to=2026-11-30");
  });
});
