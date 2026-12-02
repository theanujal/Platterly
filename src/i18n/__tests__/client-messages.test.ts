import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import en from "../../../packages/messages/en.json";
import { CLIENT_NAMESPACES, clientMessages } from "@/i18n/client-messages";

describe("clientMessages", () => {
  it("sends the browser only the shell namespaces, never the app's mobile keys", () => {
    const sent = clientMessages(en);
    expect(sent).not.toHaveProperty("mobile");
    expect(Object.keys(sent).sort()).toEqual(CLIENT_NAMESPACES.filter((ns) => ns in en).sort());
  });

  it("keeps a translation where there is one and English where it is missing", () => {
    const all = { ...en, orderStatus: { ...en.orderStatus, APPROVED: "ఆమోదించబడింది" } };
    const sent = clientMessages(all) as { orderStatus: Record<string, string> };
    expect(sent.orderStatus.APPROVED).toBe("ఆమోదించబడింది");
    expect(sent.orderStatus.PENDING_REVIEW).toBe("Pending Review");
  });

  it("stays within 3 KB gzipped in English, so live pages barely grow", () => {
    expect(gzipSync(JSON.stringify(clientMessages(en))).length).toBeLessThanOrEqual(3072);
  });
});
