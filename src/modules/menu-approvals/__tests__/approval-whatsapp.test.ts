import { describe, it, expect } from "vitest";
import { approvalWhatsAppUrl } from "../approval-whatsapp";

const text = (url: string) => decodeURIComponent(new URL(url).searchParams.get("text") ?? "");

describe("approvalWhatsAppUrl (#127)", () => {
  const base = { customerName: "Asha", kitchenName: "Dummy Kitchen", link: "https://x/y" };

  it("opens a chat with the customer's number and the approval message", () => {
    const url = approvalWhatsAppUrl({ ...base, phone: "9876543210", purpose: "approval" });
    expect(url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(text(url!)).toBe("Hi Asha, this is Dummy Kitchen. Here is your menu for approval: https://x/y");
  });

  it("asks for the venue and delivery details once the menu is approved", () => {
    const url = approvalWhatsAppUrl({ ...base, phone: "+91 98765 43210", purpose: "venue" });
    expect(url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(text(url!)).toBe("Hi Asha, this is Dummy Kitchen. Please share the venue and delivery details for your event here: https://x/y");
  });

  it("gives no link without a usable number", () => {
    for (const phone of [null, undefined, "", "12", "+91 12345"]) expect(approvalWhatsAppUrl({ ...base, phone, purpose: "approval" })).toBeNull();
  });
});
