import type { Metadata } from "next";
import { ArrowRight, Check, Icon } from "@/components/icons";
import { FeatureShowcase } from "@/components/feature-showcase";
import { Faq } from "@/components/faq";
import { JsonLd } from "@/components/json-ld";
import { HowSteps } from "@/components/how-steps";
import { ProductTile } from "@/components/product-tile";
import { Voices } from "@/components/proof";
import { Reveal } from "@/components/reveal";
import { ClosingBand } from "@/components/closing-band";
import { Badge, ButtonLink, Panel } from "@/components/ui";
import { CATERING } from "@/content/catering";
import { getPricing } from "@/lib/content";
import { offersFrom } from "@/lib/pricing";
import { CATERING_PRODUCT, productVars } from "@/content/products";
import { ORGANIZATION_ID, pageLinks, SITE, TESTIMONIALS } from "@/content/site";

export const metadata: Metadata = {
  title: { absolute: "Catering Management Software | Caterly by Platterly" },
  description: "Catering management software for enquiries, orders, menus, kitchen and payments. Less manual work, fewer missed details. Start free for 7 days.",
  ...pageLinks("/caterly/"),
};

/** A paid plan's button starts a paid sign-up (no trial: sign up, pay in the Store, then into Caterly); the trial and the built-in fallback cards start a sign-up (`SITE.signupUrl`, #178). */
function planHref(code: string | undefined, interval: "MONTHLY" | "ANNUAL"): string {
  return code ? `${SITE.appUrl}api/platform/sso/start?plan=${encodeURIComponent(code)}&interval=${interval}` : SITE.signupUrl;
}

export default async function CateringPage() {
  const PRICING = await getPricing();
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: CATERING.faq.items.map((item) => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: item.a } })),
  };
  const appLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Caterly by Platterly",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: `${SITE.url}/caterly/`,
    description: CATERING.hero.copy,
    offers: offersFrom(PRICING),
    publisher: { "@id": ORGANIZATION_ID },
  };

  const d = (n: number) => ({ "--d": `${n}ms` }) as React.CSSProperties;

  return (
    <>
      <JsonLd data={appLd} />
      <JsonLd data={faqLd} />

      {/* 01 Hero: a full-width gradient panel and nothing else, like calendly.com's product pages: the product's tile and name, one headline, one line, two buttons */}
      <section aria-labelledby="hero">
        <div className="relative isolate flex min-h-[calc(100vh-108px)] flex-col items-center justify-center overflow-hidden px-5 pb-24 pt-32 text-center" style={{ background: "var(--aurora)", ...productVars(CATERING_PRODUCT) }}>
          <p style={d(0)} className="enter inline-flex items-center gap-3 text-xl font-medium">
            <ProductTile product={CATERING_PRODUCT} className="size-9" iconClass="size-5" />
            Caterly by Platterly
          </p>
          <h1 id="hero" style={d(80)} className="h-display enter mx-auto mt-6 max-w-4xl">
            {CATERING.hero.title}
          </h1>
          <p style={d(140)} className="h-sub enter mx-auto mt-5 max-w-3xl">
            {CATERING.hero.line}
          </p>
          <p style={d(180)} className="enter mx-auto mt-5 max-w-2xl text-balance text-lg leading-relaxed sm:text-xl">
            {CATERING.hero.copy}
          </p>
          <div style={d(280)} className="enter mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
            <ButtonLink href={SITE.signupUrl} track="trial">Start your 7-day free trial</ButtonLink>
            <ButtonLink href="/talk-to-us/" variant="outline">Book a demo</ButtonLink>
          </div>
          <p style={d(340)} className="enter mt-4 text-sm">
            No credit card required •{" "}
            <a href="#pricing" className="font-medium underline underline-offset-4">
              See plans
            </a>
          </p>
        </div>
      </section>

      {/* 02 Features: a long list beside a gradient panel with the real screen */}
      <div id="features" className="py-8 md:py-16">
        <FeatureShowcase id="features-title" label="Caterly" product={CATERING_PRODUCT} title={CATERING.features.title} items={CATERING.features.groups} />
      </div>

      {/* The plain answer to what people search for */}
      <section aria-labelledby="about" className="mx-auto w-full max-w-3xl px-5 py-16 sm:px-8 md:py-24">
        <Reveal>
          <h2 id="about" className="h-section text-center">
            {CATERING.about.title}
          </h2>
          <div className="mt-8 flex flex-col gap-5 text-lg leading-relaxed text-slate-gray">
            {CATERING.about.paragraphs.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </div>
        </Reveal>
      </section>

      {/* 03 How it works: a sideways row of coloured cards, each a small designed version of one screen */}
      <section aria-labelledby="how" className="py-16 md:py-24">
        <Reveal className="mx-auto flex max-w-3xl flex-col items-center gap-5 px-5 text-center">
          <p className="eyebrow">How it works</p>
          <h2 id="how" className="h-section">
            Easy and flexible catering management
          </h2>
        </Reveal>
        <div className="mt-14">
          <HowSteps steps={CATERING.howSteps} />
        </div>
      </section>

      {/* 04 The day itself */}
      <div className="py-8 md:py-16">
        <FeatureShowcase id="chapters" label="Kitchen and delivery" product={CATERING_PRODUCT} title={CATERING.chapters.title} items={CATERING.chapters.items} flip />
      </div>

      <Voices items={TESTIMONIALS} />

      {/* 05 Use cases */}
      <section aria-labelledby="usecases" className="mx-auto w-full max-w-[1328px] px-5 py-20 sm:px-8 md:py-28">
        <Reveal className="mx-auto max-w-3xl text-center">
          <h2 id="usecases" className="h-section">
            {CATERING.useCases.title}
          </h2>
        </Reveal>
        <Reveal as="ul" className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CATERING.useCases.items.map((item, index) => (
            <li key={item.title} style={d(index * 100)} className="rv-child lift group flex flex-col overflow-hidden rounded-[32px] bg-paper hover:shadow-product">
              <div className={`cw-${(["sunrise", "blossom", "citrus", "dusk"] as const)[index]} relative flex aspect-[5/4] items-center justify-center overflow-hidden`}>
                <div aria-hidden className="bars absolute inset-x-0 top-[24%] h-[52%] opacity-50" />
                <span className="relative flex size-20 items-center justify-center rounded-[26px] bg-paper shadow-product transition-transform duration-500 ease-calendly group-hover:-translate-y-1 group-hover:scale-105">
                  <Icon name={["calendar", "clipboard", "users", "truck"][index]} className="size-9 text-brand" />
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-2 p-7">
                <h3 className="h-sub !text-[1.375rem]">{item.title}</h3>
                <p className="text-base leading-relaxed text-slate-gray">{item.text}</p>
              </div>
            </li>
          ))}
        </Reveal>
      </section>

      {/* 06 WhatsApp */}
      <section aria-labelledby="whatsapp" className="mx-auto w-full max-w-[1328px] px-5 pb-20 sm:px-8 md:pb-28">
        <Reveal className="mx-auto max-w-3xl rounded-[32px] bg-badge-fill p-8 ring-1 ring-brand/10 sm:p-12">
          <h2 id="whatsapp" className="h-section text-center">
            {CATERING.whatsapp.title}
          </h2>
          <ul className="mt-8 flex flex-col gap-4">
            {CATERING.whatsapp.items.map((text) => (
              <li key={text} className="flex gap-3 text-lg leading-relaxed text-slate-gray">
                <Check className="mt-1.5 size-5 shrink-0 text-brand" aria-hidden />
                {text}
              </li>
            ))}
          </ul>
        </Reveal>
      </section>

      {/* 07 Pricing */}
      <Panel label="pricing-title" id="pricing" className="px-4 py-20 sm:px-10 md:py-28">
        <div className="mx-auto max-w-[1328px]">
          <Reveal className="mx-auto flex max-w-3xl flex-col items-center gap-5 text-center">
            <h2 id="pricing-title" className="h-section">
              Simple plans for growing caterers
            </h2>
            <p className="text-lg text-slate-gray">{PRICING.note}</p>
          </Reveal>
          <div className={`mx-auto mt-14 grid gap-4 md:grid-cols-2 ${PRICING.plans.length > 2 ? "max-w-6xl lg:grid-cols-3" : "max-w-4xl"}`}>
            {PRICING.plans.map((plan, index) => (
              <Reveal key={plan.name} delay={index * 120} className="flex">
                <div className={`lift flex w-full flex-col gap-5 rounded-[28px] bg-paper p-8 hover:shadow-product ${plan.featured ? "ring-2 ring-brand" : ""}`}>
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="h-sub !text-2xl">{plan.name}</h3>
                    {plan.featured && <Badge>Most popular</Badge>}
                  </div>
                  <div>
                    <p className="flex items-baseline gap-2">
                      <span className="h-display !text-5xl">{plan.price}</span>
                      <span className="text-base text-slate-gray">{plan.per}</span>
                    </p>
                    {plan.yearly && <p className="mt-2 text-sm font-medium">{plan.yearly}</p>}
                  </div>
                  <p className="text-slate-gray">{plan.blurb}</p>
                  <ul className="flex flex-col gap-3">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-3">
                        <Check className="mt-1 size-5 shrink-0 text-brand" strokeWidth={2.5} aria-hidden />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                  <ButtonLink href={planHref(plan.code, "MONTHLY")} variant={plan.featured ? "primary" : "outline"} className="mt-auto" track={plan.code ? undefined : "trial"}>
                    {plan.cta}
                  </ButtonLink>
                  {plan.code && plan.hasYearly && (
                    <a href={planHref(plan.code, "ANNUAL")} className="text-center text-sm font-medium underline underline-offset-4">
                      Pay yearly instead
                    </a>
                  )}
                </div>
              </Reveal>
            ))}
          </div>
          <p className="mt-10 text-center text-sm text-slate-gray">
            Already a customer?{" "}
            <a href={SITE.storeUrl} className="font-medium underline underline-offset-4">
              Change or renew your plan in the Store
            </a>
            .
          </p>
        </div>
      </Panel>

      {/* 08 FAQ */}
      <section aria-labelledby="faq" className="mx-auto w-full max-w-[1328px] px-5 py-24 sm:px-8 md:py-32">
        <Reveal className="mx-auto max-w-3xl text-center">
          <h2 id="faq" className="h-section">
            {CATERING.faq.title}
          </h2>
        </Reveal>
        <Reveal className="mt-14" delay={100}>
          <Faq items={CATERING.faq.items} />
        </Reveal>
      </section>

      {/* 09 The Platterly platform: the products, as on calendly.com's product pages */}
      <section aria-labelledby="platform" className="mx-auto w-full max-w-[1328px] px-5 pb-24 sm:px-8 md:pb-32">
        <Reveal className="mx-auto max-w-3xl text-center">
          <h2 id="platform" className="h-section">
            The Platterly platform
          </h2>
        </Reveal>
        <Reveal as="ul" className="mt-12 grid gap-3 md:grid-cols-2">
          <li style={d(0)} className="rv-child lift flex items-center gap-5 rounded-[28px] bg-paper p-8 hover:shadow-product">
            <ProductTile product={CATERING_PRODUCT} className="size-14 !rounded-2xl" iconClass="size-7" />
            <div>
              <p className="h-sub !text-2xl">{CATERING_PRODUCT.name}</p>
              <p className="mt-1 text-slate-gray">{CATERING_PRODUCT.tagline}</p>
            </div>
          </li>
          <li style={d(100)} className="rv-child flex items-center gap-5 rounded-[28px] border-2 border-dashed border-ink-navy/20 p-8">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-ink-navy/5 text-2xl text-slate-gray" aria-hidden>
              +
            </span>
            <div>
              <p className="h-sub !text-2xl">More on the way</p>
              <p className="mt-1 text-slate-gray">New products for food businesses will appear here.</p>
            </div>
          </li>
        </Reveal>
      </section>

      {/* 10 Closing band */}
      <ClosingBand eyebrow="Get started" title={CATERING.cta.title}>
        <p className="text-slate-gray">{CATERING.cta.copy}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <ButtonLink href={SITE.signupUrl} track="trial">
            Start your 7-day free trial <ArrowRight className="size-5" aria-hidden />
          </ButtonLink>
          <ButtonLink href="/talk-to-us/" variant="outline">Book a demo</ButtonLink>
        </div>
      </ClosingBand>
    </>
  );
}
