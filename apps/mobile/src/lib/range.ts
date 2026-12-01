/** The web Finance and Reports pages' periods: a preset, or a custom from/to (calendar dates, both included). */
export const RANGE_PRESETS = ["this-month", "last-month", "this-fy", "last-fy", "all"] as const;
export type RangeQuery = { range: (typeof RANGE_PRESETS)[number] } | { from: string; to: string };

export const rangeParams = (v: RangeQuery) => ("range" in v ? `range=${v.range}` : `from=${v.from}&to=${v.to}`);
