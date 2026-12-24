import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ reviewAction: vi.fn() }));
import { CandidateForm } from "./candidate-form";

const html = (unit: string | null) =>
  renderToStaticMarkup(createElement(CandidateForm, { c: { id: "c1", kind: "INGREDIENT", name: "Pecans", categoryName: "Dairy", foodType: null, unit, kitchenCount: 2, suggestedMatchId: null, suggestedMatchName: null } }));
const unitSelect = (unit: string | null) => /<select id="unit-c1".*?<\/select>/.exec(html(unit))![0];

// Before W5 a unit outside the list showed as the first choice, kg, and an approval would have saved that.
describe("the candidate form's unit", () => {
  it("shows a unit used abroad as itself, not kg", () => {
    expect(unitSelect("lb")).toContain('<option value="lb" selected="">lb</option>');
    expect(unitSelect("fl oz")).toContain('<option value="fl oz" selected="">fl oz</option>');
  });
  it("offers all 19 units and still starts at kg when there is none", () => {
    expect(unitSelect(null).match(/<option /g)).toHaveLength(19);
    expect(unitSelect(null)).toContain('<option value="kg" selected="">kg</option>');
  });
});
