import { createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import en from "../../../../packages/messages/en.json";
import type { Locale } from "@platterly/messages";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

// The real popup renders in a portal, which a server render leaves out: plain elements stand in for its parts.
vi.mock("@/components/ui/alert-dialog", async () => {
  const { createElement } = await import("react");
  const pass = ({ children }: { children?: ReactNode }) => createElement("div", null, children);
  const button = ({ children }: { children?: ReactNode }) => createElement("button", null, children);
  return { AlertDialog: pass, AlertDialogContent: pass, AlertDialogHeader: pass, AlertDialogFooter: pass, AlertDialogTitle: pass, AlertDialogDescription: pass, AlertDialogCancel: button, AlertDialogAction: button };
});

const render = (locale: Locale, messages: typeof en) =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, children: h(ConfirmDialog, { open: true, onOpenChange: () => {}, title: "Delete item?", description: "Gone for good.", onConfirm: () => {} }) }));

describe("ConfirmDialog default labels", () => {
  it("shows Cancel and Delete in English", () => {
    const html = render("en", en);
    expect(html).toContain("<button>Cancel</button>");
    expect(html).toContain("<button>Delete</button>");
  });

  it("shows the default cancel label in the person's language", () => {
    const html = render("ml", { ...en, common: { ...en.common, cancel: "റദ്ദാക്കുക" } });
    expect(html).toContain("<button>റദ്ദാക്കുക</button>");
  });
});
