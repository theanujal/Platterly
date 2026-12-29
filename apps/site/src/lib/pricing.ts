import { PRICING } from "@/content/catering";

/** A plan as Platterly Ops sends it in the content bundle (prices before GST). */
export interface OpsPlan {
  code: string;
  name: string;
  description: string | null;
  isTrial: boolean;
  trialDurationDays: number | null;
  priceMonthly: number | null;
  priceAnnual: number | null;
  gstPercent: number;
  highlights: string[];
  /** The plan marked "Most popular" in Ops. Absent when Ops predates the setting. */
  featured?: boolean;
}

export interface PricingCard {
  name: string;
  price: string;
  per: string;
  blurb: string;
  yearly?: string;
  /** The yearly price as a number, for the page data. */
  priceYearly?: number;
  features: readonly string[];
  cta: string;
  featured: boolean;
  /** Ops's plan code for a paid plan, so its button can start a paid sign-up (no trial, pay first). Absent on the trial and on the built-in fallback cards. */
  code?: string;
  /** True when the plan has a yearly price, so a "pay yearly" link is offered. */
  hasYearly?: boolean;
}
export interface PricingData {
  note: string;
  plans: readonly PricingCard[];
}

const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

/**
 * The pricing cards from Ops' plans: the active trial, then every active plan with a monthly price, cheapest first. A plan without a
 * monthly price is never shown. The card Ops marks featured gets the badge (never the trial); when no plan carries the field at all (an older
 * Ops), the sole paid plan is featured as before. With no plans from Ops (not set up, or an older Ops) the typed-in cards in content/catering.ts are used.
 */
export function pricingFromPlans(plans: OpsPlan[] | undefined): PricingData {
  const shown = (plans ?? []).filter((p) => p.isTrial || (p.priceMonthly !== null && p.priceMonthly > 0));
  if (shown.length === 0) return PRICING;
  const paid = shown.filter((p) => !p.isTrial);
  const gst = [...new Set(paid.map((p) => p.gstPercent))];
  const explicit = shown.some((p) => p.featured !== undefined);
  return {
    note: gst.length === 1 ? `Prices are in Indian rupees and GST (${gst[0]}%) is added at checkout.` : "Prices are in Indian rupees and GST is added at checkout.",
    plans: shown.map((p) => {
      const yearly =
        p.priceAnnual !== null && p.priceMonthly !== null
          ? `or ${rupees(p.priceAnnual)} a year + GST${p.priceAnnual < p.priceMonthly * 12 ? `, which saves ${rupees(p.priceMonthly * 12 - p.priceAnnual)}` : ""}`
          : undefined;
      return {
        name: p.isTrial ? "Free Trial" : p.name,
        price: p.isTrial ? "₹0" : rupees(p.priceMonthly ?? 0),
        per: p.isTrial ? `for ${p.trialDurationDays ?? 7} days` : "per month + GST",
        blurb: p.description ?? "",
        ...(p.isTrial ? {} : yearly ? { yearly, priceYearly: p.priceAnnual ?? undefined } : {}),
        features: p.highlights,
        cta: p.isTrial ? `Start ${p.trialDurationDays ?? 7}-day free trial` : "Get Started",
        ...(p.isTrial ? {} : { code: p.code, hasYearly: p.priceAnnual !== null }),
        featured: !p.isTrial && (explicit ? p.featured === true : paid.length === 1),
      };
    }),
  };
}

/** The same prices as schema.org offers: one for the trial, one per paid plan and billing period. */
export function offersFrom({ plans }: PricingData) {
  const offer = (name: string, price: string, unitCode?: "MON" | "ANN") => ({
    "@type": "Offer",
    name,
    price,
    priceCurrency: "INR",
    ...(unitCode ? { priceSpecification: { "@type": "UnitPriceSpecification", price, priceCurrency: "INR", billingDuration: 1, unitCode, valueAddedTaxIncluded: false } } : {}),
  });
  return plans.flatMap((plan) => {
    const price = plan.price.replace(/[^\d]/g, "");
    if (!plan.per.startsWith("per month")) return [offer(plan.name, price)];
    return [offer(`${plan.name} (monthly)`, price, "MON"), ...(plan.priceYearly ? [offer(`${plan.name} (yearly)`, String(plan.priceYearly), "ANN")] : [])];
  });
}
