import { countryOf } from "@platterly/contract/country";
import { expect, it } from "vitest";
import { buildMonthGrid, weekdayLabels } from "../date-range-picker";

it("the picker's week starts on the country's day (W7 Task 6)", () => {
  expect(weekdayLabels(countryOf("IN").weekStartsOn)).toEqual(["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]);
  expect(weekdayLabels(countryOf("GB").weekStartsOn)).toEqual(["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]);

  // February 2027 opens on a Monday: one blank on a Sunday-first grid, none on a Monday-first one.
  const feb = new Date(2027, 1, 1);
  expect(buildMonthGrid(feb, 0).indexOf(null)).toBe(0);
  expect(buildMonthGrid(feb, 0)[1]?.getDate()).toBe(1);
  expect(buildMonthGrid(feb, 1)[0]?.getDate()).toBe(1);
  // November 2026 opens on a Sunday: six blanks before it on a Monday-first grid.
  expect(buildMonthGrid(new Date(2026, 10, 1), 1).findIndex((d) => d?.getDate() === 1)).toBe(6);
});
