import { describe, expect, it } from "vitest";
import en from "../../../../packages/messages/en.json";
import { NAV_GROUPS, type NavGroupId } from "@/components/app-shell/nav-groups";

// The merged sidebar entries keep their English `label` for anything that isn't on screen; the screen reads the key.
// Both must say the same thing, or live English would change.
describe("shell nav keys", () => {
  const nav = (en as unknown as { shell?: { nav?: { groups?: Record<string, string>; tabs?: Record<string, string> } } }).shell?.nav;

  it("has each group's English under shell.nav.groups", () => {
    for (const id of Object.keys(NAV_GROUPS) as NavGroupId[]) expect(nav?.groups?.[id]).toBe(NAV_GROUPS[id].label);
  });

  it("has each tab's English under shell.nav.tabs, by the tab's key", () => {
    for (const group of Object.values(NAV_GROUPS)) {
      for (const tab of group.tabs as readonly { key?: string; label: string }[]) {
        expect(tab.key, tab.label).toBeTruthy();
        expect(nav?.tabs?.[tab.key as string]).toBe(tab.label);
      }
    }
  });
});
