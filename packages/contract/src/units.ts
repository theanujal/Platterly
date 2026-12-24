/**
 * Stock and recipe units for every Platterly kitchen (worldwide step W5). Client-safe: it imports only the country file (no Node crypto),
 * so client components reach it through the subpath alias `@platterly/contract/units`, never the package index.
 * Plan: sharat-docs/plans/2026-12-24-worldwide-w5-units.md. India's recipe maths stays in src/modules/recipes/recipe-math.ts.
 */
import { countryOf, type CountryCode } from "./country";

const METRIC_UNITS = ["kg", "g", "ltr", "ml"];
const COUNTED_UNITS = ["pcs", "dozen", "box", "packet", "bag", "bottle"];
const CUSTOMARY_UNITS = ["lb", "oz", "gallon", "quart", "pint", "cup", "fl oz", "tbsp", "tsp"];

/** The stored unit values a kitchen in India uses. */
export const INDIA_UNITS: readonly string[] = [...METRIC_UNITS, ...COUNTED_UNITS];
export const ALL_UNITS: readonly string[] = [...INDIA_UNITS, ...CUSTOMARY_UNITS];

/** The country decides how big a pint is; the measurement system only which units come first and which one is suggested. */
export type KitchenUnits = { countryCode: CountryCode; measurementSystem: "METRIC" | "US_CUSTOMARY" };

/** What 1 cup or 1 tbsp of an ingredient weighs, so a recipe in cups can use an item kept by weight. */
export type CupWeight = { grams: number; per: "cup" | "tbsp" };

// Sizes checked 2026-12-24. "Search extract" = the page refused an automated read, so only the search engine's text of it was seen.
// Weights, and every US volume: NIST Handbook 44, Appendix C: https://www.nist.gov/system/files/documents/2023/01/30/appc-23-HB44.pdf
//   lb, oz and the US gallon are exact there; quart = 1/4 gallon, pint = 1/8, cup = 8 fl oz, tbsp = 1/2 fl oz, tsp = 1/3 tbsp, 128 fl oz = 1 gallon.
//   The exact spoons are used, not NIST's rounded 15 and 5 ml, so that 16 tbsp make a US cup.
// Imperial gallon 4.54609 L (UK and Canada): NIST SP 811, Appendix B.8: https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b8
//   quart = 1/4, pint = 1/8, fl oz = 1/160: Measurement Canada GEN-50: https://ised-isde.canada.ca/site/measurement-canada/en/laws-and-requirements/gen-50-use-trade-units-measurement-defined-weights-and-measures-act
// UK spoons 15 and 5 ml: West Suffolk NHS: https://www.wsh.nhs.uk/CMS-Documents/Patient-leaflets/NutritionandDieteticService/6790-1-Fluid-restriction-guidance.pdf
// UK cup 250 ml: no UK law names a cup; UCLH NHS (search extract): https://www.uclh.nhs.uk/patients-and-visitors/patient-information-pages/carbohydrate-counting-using-cup-measures
// Canada cup 250 and tbsp 15 ml: Safe Food for Canadians Regulations s. 241 (search extract, 2022 version): https://laws-lois.justice.gc.ca/eng/Regulations/SOR-2018-108/section-241-20220621.html
//   tsp 5 ml: CFIA labelling guide, 2006 (search extract): https://bac-lac.wayback.archive-it.org/web/20060302165956/http:/www.inspection.gc.ca/english/fssa/labeti/nutrikit/sectce.pdf
// Australia cup 250, tbsp 20, tsp 5 ml: NSW Health (search extract): https://www.health.nsw.gov.au/heal/schools/Documents/oosh/EatSmartPlaySmart_Manual_ThirdEdition-V7.pdf
const GRAMS: Readonly<Record<string, number>> = { kg: 1000, g: 1, lb: 453.59237, oz: 28.349523125 };

const METRIC_ML = { ltr: 1000, ml: 1 };
const IMPERIAL_ML = { gallon: 4546.09, quart: 1136.5225, pint: 568.26125, cup: 250, "fl oz": 28.4130625, tbsp: 15, tsp: 5 };
const MILLILITRES: Readonly<Record<CountryCode, Readonly<Record<string, number>>>> = {
  IN: METRIC_ML,
  US: { ...METRIC_ML, gallon: 3785.411784, quart: 946.352946, pint: 473.176473, cup: 236.5882365, "fl oz": 29.5735295625, tbsp: 14.78676478125, tsp: 4.92892159375 },
  GB: { ...METRIC_ML, ...IMPERIAL_ML },
  CA: { ...METRIC_ML, ...IMPERIAL_ML },
  AU: { ...METRIC_ML, cup: 250, tbsp: 20, tsp: 5 },
};

/** A kitchen's unit settings from its organization row; India and metric when missing or unknown. */
export function kitchenUnits(org: { countryCode?: string | null; measurementSystem?: string | null }): KitchenUnits {
  return { countryCode: countryOf(org.countryCode).code, measurementSystem: org.measurementSystem === "US_CUSTOMARY" ? "US_CUSTOMARY" : "METRIC" };
}

/** The units a kitchen can choose, its own system first. India always gets today's 10. */
export function unitsOffered(k: KitchenUnits): readonly string[] {
  if (k.countryCode === "IN") return INDIA_UNITS;
  const customary = CUSTOMARY_UNITS.filter((u) => u in GRAMS || u in MILLILITRES[k.countryCode]);
  return k.measurementSystem === "US_CUSTOMARY" ? [...customary, ...METRIC_UNITS, ...COUNTED_UNITS] : [...METRIC_UNITS, ...customary, ...COUNTED_UNITS];
}

/** A quantity in another unit, not rounded. Null when it cannot be converted; weight to volume needs the cup weight. */
export function convertUnit(quantity: number, from: string, to: string, k: KitchenUnits, cup?: CupWeight | null): number | null {
  if (from === to) return quantity;
  const offered = unitsOffered(k);
  if (!offered.includes(from) || !offered.includes(to)) return null;
  const ml = MILLILITRES[k.countryCode];
  if (GRAMS[from] && GRAMS[to]) return (quantity * GRAMS[from]) / GRAMS[to];
  if (ml[from] && ml[to]) return (quantity * ml[from]) / ml[to];
  if (!cup || !(cup.grams > 0) || !ml[cup.per]) return null;
  const gramsPerMl = cup.grams / ml[cup.per];
  if (ml[from] && GRAMS[to]) return (quantity * ml[from] * gramsPerMl) / GRAMS[to];
  if (GRAMS[from] && ml[to]) return (quantity * GRAMS[from]) / gramsPerMl / ml[to];
  return null;
}

const TO_CUSTOMARY: Readonly<Record<string, string>> = { kg: "lb", g: "oz", ltr: "quart", ml: "fl oz" };
const TO_METRIC: Readonly<Record<string, string>> = { lb: "kg", oz: "g", gallon: "ltr", quart: "ltr", pint: "ltr", cup: "ml", "fl oz": "ml", tbsp: "ml", tsp: "ml" };

/** The unit to suggest to this kitchen for an ingredient the library keeps in `unit`. A choice of unit only: it converts no quantity. */
export function suggestedUnit(unit: string, k: KitchenUnits): string {
  const offered = unitsOffered(k);
  const customary = TO_CUSTOMARY[unit];
  if (k.measurementSystem === "US_CUSTOMARY" && customary && offered.includes(customary)) return customary;
  return offered.includes(unit) ? unit : (TO_METRIC[unit] ?? unit);
}
