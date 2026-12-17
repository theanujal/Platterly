import { READY } from "../../../../../packages/messages/index";

jest.mock("../auth", () => ({ useAuth: jest.fn() }));
jest.mock("use-intl", () => ({ IntlProvider: jest.fn() }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { RELEASE_CATALOGS } = require("../i18n") as typeof import("../i18n");

describe("the catalogs a release build ships", () => {
  it("has one for every READY language besides English, so a ready language never shows English in a release build", () => {
    for (const locale of READY.filter((l) => l !== "en")) expect(Object.keys(RELEASE_CATALOGS[locale] ?? {}).length).toBeGreaterThan(0);
  });

  it("ships no draft that is not READY (the drafts stay in development builds only)", () => {
    expect(Object.keys(RELEASE_CATALOGS).filter((l) => !READY.includes(l as never))).toEqual([]);
  });
});
