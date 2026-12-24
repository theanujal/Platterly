import en from "../../../../../packages/messages/en.json";
import hi from "../../../../../packages/messages/hi.json";
import kn from "../../../../../packages/messages/kn.json";
import ml from "../../../../../packages/messages/ml.json";
import ta from "../../../../../packages/messages/ta.json";
import te from "../../../../../packages/messages/te.json";

// The app has no unit list: every stock and purchasing line prints the unit the server sends ("fl oz", "lb"). A translation that wrote a unit
// in, or dropped it, would show a kitchen abroad the wrong amount.
describe("units in the app (W5)", () => {
  it.each(Object.entries({ en, hi, kn, ml, ta, te }))("%s prints the server's unit on every quantity line", (_, catalog) => {
    const { purchasing, stock } = catalog.mobile;
    const lines = [stock.low, purchasing.ordered, purchasing.received, purchasing.receiptLine, purchasing.extra, purchasing.quantity, purchasing.lineQuantity];
    for (const line of lines) {
      expect(line.replace("{unit}", "fl oz")).toContain("fl oz");
      expect(line).not.toMatch(/\b(kg|ltr)\b/);
    }
  });
});
