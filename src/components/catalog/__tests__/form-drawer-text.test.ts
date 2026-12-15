import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../packages/messages/en.json";
import { clientMessages } from "@/i18n/client-messages";
import { DrawerForm } from "../form-drawer";

type Messages = Record<string, Record<string, unknown>>;
const EN = clientMessages(en as unknown as Messages) as Messages;
// A Hindi page's shared messages once the drafts land; fixed words here, so the test doesn't depend on the drafts' wording.
const HI: Messages = { ...EN, common: { ...EN.common, cancel: "रद्द करें", saving: "सहेजा जा रहा है…" } };

const render = (el: ReactElement, messages: Messages = EN, locale: Locale = "en") =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, timeZone: "Asia/Kolkata", children: el })).replace(/<!-- -->/g, "");

const form = (props: Partial<Parameters<typeof DrawerForm>[0]>) =>
  h(DrawerForm, { onSubmit: () => {}, error: null, pending: false, submitLabel: "Create", onCancel: () => {}, children: h("input"), ...props });
/** The submit button's markup, class names dropped (they contain "disabled:" variants). */
const submit = (html: string) => (html.match(/<button type="submit"[^>]*>.*?<\/button>/)?.[0] ?? "").replace(/class="[^"]*"/, "");

describe("the shared drawer's own words (L2 customers, decision 1)", () => {
  it("keeps today's English: Cancel, and Saving… while pending", () => {
    const html = render(form({ pending: true }));
    expect(html).toContain(">Cancel</button>");
    expect(submit(html)).toContain("Saving…");
  });

  it("words Cancel and Saving… from common in the person's language", () => {
    const html = render(form({ pending: true }), HI, "hi");
    expect(html).toContain(">रद्द करें</button>");
    expect(submit(html)).toContain("सहेजा जा रहा है…");
    expect(html).not.toContain("Saving…");
  });

  it("has common.saving in the shared catalog with today's text", () => {
    expect((en.common as Record<string, unknown>).saving).toBe("Saving…");
  });

  it("keeps an edit drawer's Save off until something changed, whatever its label says (requireChange)", () => {
    expect(submit(render(form({ submitLabel: "परिवर्तन सहेजें", requireChange: true, dirty: false }), HI, "hi"))).toContain("disabled");
    expect(submit(render(form({ submitLabel: "परिवर्तन सहेजें", requireChange: true, dirty: true }), HI, "hi"))).not.toContain("disabled");
  });

  it("still treats an English \"Save changes\" drawer as an edit drawer for the callers that don't pass requireChange", () => {
    expect(submit(render(form({ submitLabel: "Save changes", dirty: false })))).toContain("disabled");
    expect(submit(render(form({ submitLabel: "Save changes", dirty: true })))).not.toContain("disabled");
    expect(submit(render(form({ submitLabel: "Create", dirty: false })))).not.toContain("disabled");
  });
});
