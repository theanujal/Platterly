import { appPathFor } from "../push-path";

describe("where a tapped push opens", () => {
  it("opens the app's own screens for the web paths Caterly sends", () => {
    expect(appPathFor("/orders/abc123")).toBe("/orders/abc123");
    expect(appPathFor("/kitchen-dashboard/sel_1")).toBe("/kitchen-dashboard/sel_1");
    expect(appPathFor("/dashboard")).toBe("/dashboard");
  });

  it("sends anything else to Alerts: unknown screens, other sites, odd input", () => {
    for (const url of ["/invoices/1", "https://evil.example/orders/1", "//evil.example", "/orders/../../x", "/orders/", undefined, 42]) {
      expect(appPathFor(url)).toBe("/notifications");
    }
  });
});
