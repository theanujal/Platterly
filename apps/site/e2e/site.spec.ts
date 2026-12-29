import { test, expect, type Page } from "@playwright/test";

const APP = "https://catering.platterly.in/";
const SIGNUP = "https://catering.platterly.in/api/platform/sso/start?signup=1";
const STORE = "https://store.platterly.in/";
const ACCOUNT = "https://account.platterly.in/";

async function loadLazyImages(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 500) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 80));
    }
  });
}

test("home: the headline, the Products menu, and the calls to action", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Software built for the food business.");
  await expect(page).toHaveTitle("Platterly | Catering management software");
  // Sign in and Get Started Free both open the app's sign-in and sign-up screen
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "Contact Sales" })).toHaveAttribute("href", "/talk-to-us/");
  await expect(header.getByRole("link", { name: "Get Started", exact: true })).toHaveAttribute("href", SIGNUP);
  // Products opens a menu with Catering, which goes to the Catering page
  await header.getByRole("button", { name: "Product" }).click();
  await header.getByRole("link", { name: /Caterly by Platterly/ }).click();
  await expect(page).toHaveURL(/\/caterly\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Catering management software");
  await expect(page.getByText("Run your catering business without the chaos.")).toBeVisible();
});

test("existing customers are sent to the Account and the Store: the footer, the Resources menu and the pricing section; sign-up and log-in still start at the product", async ({ page }) => {
  await page.goto("/caterly/");
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link", { name: "Your Account" })).toHaveAttribute("href", ACCOUNT);
  await expect(footer.getByRole("link", { name: "Store", exact: true })).toHaveAttribute("href", STORE);
  await expect(footer.getByRole("link", { name: "Log in" })).toHaveAttribute("href", APP);
  const header = page.getByRole("banner");
  await header.getByRole("button", { name: "Resources" }).click();
  await expect(header.getByRole("link", { name: "Your Account" })).toHaveAttribute("href", ACCOUNT);
  await expect(header.getByRole("link", { name: "Store", exact: true })).toHaveAttribute("href", STORE);
  await expect(page.getByRole("link", { name: "Change or renew your plan in the Store" })).toHaveAttribute("href", STORE);
  await expect(header.getByRole("link", { name: "Get Started", exact: true })).toHaveAttribute("href", SIGNUP);
});

test("a free-trial button sends trial_click to Tag Manager; Log in, to the same address, sends nothing", async ({ page }) => {
  // Stay on the page (and keep its dataLayer): cancel the trip to the app after every click listener has run.
  await page.addInitScript(() => window.addEventListener("click", (e) => { if ((e.target as Element).closest?.(`a[href^="https://catering.platterly.in"]`)) e.preventDefault(); }));
  const trialClicks = () => page.evaluate(() => ((window as Window & { dataLayer?: { event?: string }[] }).dataLayer ?? []).filter((e) => e.event === "trial_click"));
  await page.goto("/caterly/");
  await page.getByRole("contentinfo").getByRole("link", { name: "Log in" }).click();
  expect(await trialClicks()).toEqual([]);
  await page.getByRole("banner").getByRole("link", { name: "Get Started", exact: true }).click();
  expect(await trialClicks()).toEqual([{ event: "trial_click", page: "/caterly/", link_text: "Get Started" }]);
});

test("catering: every section, the pricing figures and the ten questions", async ({ page }) => {
  await page.goto("/caterly/");
  for (const heading of [
    "Everything your catering team needs.",
    "What is catering management software?",
    "Easy and flexible catering management",
    "Built for the day the kitchen is busiest.",
    "Built for different catering businesses.",
    "The Platterly platform",
    "Simple plans for growing caterers",
    "Frequently asked questions.",
    "Your next event shouldn't start with another spreadsheet.",
  ]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }
  // the product page opens on a full-width gradient hero: the free trial first, a demo button, and a plain link to the plans
  const hero = page.locator("section[aria-labelledby=hero]");
  await expect(hero.getByRole("link").first()).toHaveText("Start your 7-day free trial");
  await expect(hero.getByRole("link").first()).toHaveAttribute("href", SIGNUP);
  await expect(hero.getByRole("link", { name: "Book a demo" })).toHaveAttribute("href", "/talk-to-us/");
  await expect(page.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "#pricing");
  // how it works: five numbered cards in a row that scrolls sideways
  const how = page.getByRole("list", { name: /How it works/ });
  await expect(how.getByRole("listitem")).toHaveCount(5);
  await expect(how).toContainText("01 — Add the customer and the event");
  await expect(how).toContainText("05 — Deliver, then get paid");
  await page.getByRole("button", { name: "Next steps" }).click();
  await expect(how.getByRole("img").first()).toBeVisible(); // the real screens, not drawings
  // pricing as it stands in the product
  const pricing = page.locator("section", { has: page.getByRole("heading", { name: "Simple plans for growing caterers" }) });
  await expect(pricing).toContainText("₹3,000");
  await expect(pricing).toContainText("₹33,000 a year");
  await expect(pricing).toContainText("GST");
  // WhatsApp: only what works today (one-tap sends from the kitchen's own number, team alerts)
  const whatsapp = page.locator("section[aria-labelledby=whatsapp]");
  await expect(whatsapp.getByRole("heading", { name: "Works with the WhatsApp you already use" })).toBeVisible();
  await expect(whatsapp.getByRole("listitem")).toHaveCount(2);
  await expect(whatsapp).toContainText("on your own number");
  // the ten questions open and close
  const questions = page.locator("section[aria-labelledby=faq] button[aria-expanded]");
  await expect(questions).toHaveCount(10);
  await questions.first().click();
  await expect(questions.first()).toHaveAttribute("aria-expanded", "true");
  await questions.first().click();
  await expect(questions.first()).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("link", { name: "Start your 7-day free trial" }).first()).toHaveAttribute("href", SIGNUP);
});

test("the gradient loads, and the product visuals are the real screens, each with a description", async ({ page, request }) => {
  await page.goto("/caterly/");
  await loadLazyImages(page);
  await expect(page.locator("#final").locator("xpath=ancestor::section").locator("img")).toHaveCount(0);
  expect((await request.get("/media/gradient.webp")).ok()).toBe(true);
  // the feature chapter shows a real Caterly screen in a coloured panel, with alt text saying which one
  const chapter = page.locator("section", { has: page.locator("#features-title") });
  await chapter.scrollIntoViewIfNeeded();
  await expect(chapter.getByRole("img", { name: /Calendar page in Caterly/ }).locator("visible=true").first()).toBeVisible();
  // every picture of a screen in the page has alt text
  expect(await page.locator("main img[src*='/media/']:not([alt])").count()).toBe(0);
});

test("the policies, About and the new pages are in the footer and each has one heading", async ({ page }) => {
  const footer = () => page.getByRole("contentinfo");
  for (const [link, heading, url] of [
    ["Privacy Policy", "Privacy Policy", /\/privacy\/$/],
    ["Terms and Conditions", "Terms and Conditions", /\/terms\/$/],
    ["Cancellation and Refund", "Cancellation and Refund Policy", /\/refund\/$/],
    ["Cookie Policy", "Cookie Policy", /\/cookie-policy\/$/],
    ["Shipping and Delivery", "Shipping and Delivery", /\/shipping-and-delivery\/$/],
    ["Security", "Security", /\/security\/$/],
    ["About Platterly", "Software for the work behind the food", /\/about\/$/],
    ["Blog", "Ideas for running a catering business", /\/blog\/$/],
    ["What's new", "What we have shipped", /\/whats-new\/$/],
    ["Upcoming features", "What we are working towards", /\/upcoming\/$/],
    ["Contact us", "We are here to help", /\/contact\/$/],
    ["Talk to us", "Let's see how Platterly fits your kitchen", /\/talk-to-us\/$/],
  ] as const) {
    await page.goto("/");
    await footer().getByRole("link", { name: link, exact: true }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
  }
  await page.goto("/refund/");
  await expect(page.getByText("Monthly plans renew automatically").first()).toBeVisible();
});

test("policy pages: a contents list that follows you, the company named, and the no-refund rule", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/terms/");
  const toc = page.getByRole("navigation", { name: "On this page" });
  await expect(toc.getByRole("link").first()).toBeVisible();
  expect(await toc.getByRole("link").count()).toBeGreaterThan(5);
  await toc.getByRole("link").nth(2).click();
  await expect(page).toHaveURL(/#/);
  await expect(page.getByText("Fragen Network Private Limited").first()).toBeVisible();
  await expect(page.getByText("The courts at Bangalore, India have exclusive jurisdiction")).toBeVisible();
  await page.goto("/refund/");
  await expect(page.getByText("Payments for Platterly plans are not refundable.")).toBeVisible();
  await expect(page.getByText(/draft|lawyer/i)).toHaveCount(0);
  await expect(page.getByText("within 7 working days of approving it")).toBeVisible();
  await page.goto("/contact/");
  await expect(page.getByText("JP Nagar 7th Phase")).toBeVisible();
  await expect(page.getByText("Monday to Saturday, 10 am to 6 pm IST")).toBeVisible();
  await page.goto("/cookie-policy/");
  await expect(page.getByRole("table").first()).toBeVisible();
  await expect(page.getByText("uses analytics and marketing cookies only if you accept them")).toBeVisible();
});

test("search words: the Caterly title and the descriptions say catering management software, and the Organization lists the social profiles", async ({ page }) => {
  await page.goto("/caterly/");
  await expect(page).toHaveTitle("Catering Management Software | Caterly by Platterly"); // absolute: the brand only once (#53)
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /^Catering management software for /);
  await page.goto("/");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /^Platterly builds catering management software/);
  const sameAs = await page.evaluate(() => {
    const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent ?? "{}"));
    return ld.find((d) => d["@type"] === "Organization")?.sameAs;
  });
  expect(sameAs).toEqual(["https://www.facebook.com/platterlyindia", "https://www.instagram.com/platterlyindia/", "https://www.linkedin.com/company/getplatterly"]);
});

test("search files: the sitemap lists every page and robots allows the site", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const path of ["", "caterly/", "about/", "talk-to-us/", "contact/", "blog/", "whats-new/", "upcoming/", "privacy/", "terms/", "refund/", "cookie-policy/", "shipping-and-delivery/", "security/", "blog/plan-a-multi-day-wedding-menu/"]) expect(sitemap).toContain(`<loc>https://platterly.in/${path}</loc>`);
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toMatch(/Allow: \//);
  expect(robots).toContain("Sitemap: https://platterly.in/sitemap.xml");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("the menu opens, nothing scrolls sideways, and the buttons fill the width", async ({ page }) => {
    for (const path of ["/", "/caterly/", "/about/", "/privacy/", "/terms/", "/refund/"]) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
    }
    await page.goto("/");
    await page.getByRole("button", { name: "Open menu" }).click();
    const mobile = page.locator("#mobile-menu");
    await expect(mobile.getByRole("link", { name: "Caterly by Platterly" })).toBeVisible();
    await expect(mobile.getByRole("link", { name: "Get Started", exact: true })).toHaveAttribute("href", SIGNUP);
    await expect(mobile.getByRole("link", { name: "Contact Sales" })).toHaveAttribute("href", "/talk-to-us/");
    await mobile.getByRole("link", { name: "About Platterly" }).click();
    await expect(page).toHaveURL(/\/about\/$/);
    await expect(page.locator("#mobile-menu")).toHaveCount(0); // closes on navigation
    // The main buttons in the hero are full width
    await page.goto("/");
    const box = await page.getByRole("main").getByRole("link", { name: "Explore Caterly" }).first().boundingBox();
    expect(box!.width).toBeGreaterThan(280);
  });
});

test("Talk to us: the form checks every field, ignores robots, and a valid request opens a ready-written email", async ({ page }) => {
  await page.goto("/talk-to-us/");
  await expect(page.getByRole("heading", { name: "What happens next" })).toBeVisible();
  const form = page.getByRole("form", { name: "Talk to us" });
  await form.getByRole("button", { name: "Request a call" }).click();
  await expect(form.getByText("Please enter your name.")).toBeVisible();
  await expect(form.getByText("Please enter a valid email address.")).toBeVisible();
  await expect(form.getByText("Please enter a valid phone number.")).toBeVisible();
  await expect(form.getByText("Please choose the kind of business you run.")).toBeVisible();
  await form.getByLabel("Your name").fill("Asha Rao");
  await form.getByLabel("Email").fill("asha@");
  await form.getByLabel("Phone number").fill("123");
  await form.getByLabel("What do you run?").selectOption("Wedding caterer");
  await form.getByRole("button", { name: "Request a call" }).click();
  await expect(form.getByText("Please enter a valid email address.")).toBeVisible();
  await expect(form.getByText("Please enter a valid phone number.")).toBeVisible();
  await expect(form.getByText("Please enter your name.")).toHaveCount(0);
  await form.getByLabel("Email").fill("asha@example.com");
  await form.getByLabel("Phone number").fill("+91 98765 43210");
  await form.getByRole("button", { name: "Request a call" }).click();
  const done = page.getByRole("status");
  await expect(done).toContainText("send the email");
  await expect(done).toContainText("hello@platterly.in");
});

test("Talk to us: a robot that fills the hidden field is thanked and nothing is sent", async ({ page }) => {
  await page.goto("/talk-to-us/");
  const form = page.getByRole("form", { name: "Talk to us" });
  await form.getByLabel("Your name").fill("Robot Rao");
  await form.getByLabel("Email").fill("robot@example.com");
  await form.getByLabel("Phone number").fill("+91 98765 43210");
  await form.getByLabel("What do you run?").selectOption("Other food business");
  await form.locator("input[name='website']").evaluate((el: HTMLInputElement) => { el.value = "https://spam.example"; });
  await form.getByRole("button", { name: "Request a call" }).click();
  await expect(page.getByRole("status")).toContainText("Thank you, we have it.");
});

test("Contact us: channels, only the ones we have, a form that needs a subject and a message, and a short FAQ", async ({ page }) => {
  await page.goto("/contact/");
  const channels = page.getByRole("list").filter({ has: page.getByRole("heading", { name: "Email" }) });
  await expect(channels.getByRole("link", { name: "hello@platterly.in" })).toHaveAttribute("href", "mailto:hello@platterly.in");
  // the business number is set in content/site.ts, so the Phone channel shows, as a call link
  await expect(channels.getByRole("link", { name: "+91 7624964646" })).toHaveAttribute("href", "tel:+917624964646");
  await expect(page.getByRole("heading", { name: "WhatsApp" })).toHaveCount(0);
  const form = page.getByRole("form", { name: "Contact us" });
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(form.getByText("Please choose what this is about.")).toBeVisible();
  await expect(form.getByText("Please tell us a little more (at least a sentence).")).toBeVisible();
  await form.getByLabel("Your name").fill("Asha Rao");
  await form.getByLabel("Email").fill("asha@example.com");
  await form.getByLabel("What is this about?").selectOption("Billing or an invoice");
  await form.getByLabel("Your message").fill("Could you resend my last invoice, please?");
  await form.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("status")).toContainText("hello@platterly.in");
  expect(await page.locator("button[aria-expanded][aria-controls]").count()).toBeGreaterThanOrEqual(4);
});

test("blog: a list with topic filters, an article with its own page, and a feed", async ({ page, request }) => {
  await page.goto("/blog/");
  const cards = page.getByRole("list").filter({ has: page.getByRole("heading", { level: 2 }) }).locator("> li");
  await expect(cards).toHaveCount(4);
  await page.getByRole("button", { name: "Payments", exact: true }).click();
  await expect(cards).toHaveCount(1);
  await page.getByRole("button", { name: "All" }).click();
  await page.getByRole("link", { name: /How to plan a multi-day wedding menu/ }).click();
  await expect(page).toHaveURL(/\/blog\/plan-a-multi-day-wedding-menu\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How to plan a multi-day wedding menu without losing track");
  await expect(page.getByRole("heading", { name: "Count adults and children separately" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Start your 7-day free trial" }).last()).toBeVisible();
  const rss = await (await request.get("/blog/rss.xml")).text();
  expect(rss).toContain("<title>How to plan a multi-day wedding menu without losing track</title>");
  const missing = await request.get("/blog/not-a-post/");
  expect(missing.status()).toBe(404);
});

test("What's new lists what has shipped by month, and Upcoming shows the roadmap in three columns", async ({ page }) => {
  await page.goto("/whats-new/");
  await expect(page.getByRole("heading", { name: "October 2026" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "September 2026" })).toBeVisible();
  expect(await page.locator("article").count()).toBeGreaterThanOrEqual(8);
  await page.goto("/upcoming/");
  for (const column of ["Planned", "In progress", "In beta"]) await expect(page.getByRole("region", { name: column })).toBeVisible();
  await expect(page.getByRole("region", { name: "Planned" }).getByText("WhatsApp messages to your customers")).toBeVisible();
  await expect(page.getByRole("link", { name: "Suggest a feature" })).toHaveAttribute("href", "/contact/");
});

test("the announcement bar shows the notice, closes, and stays closed on every page", async ({ page }) => {
  await page.goto("/");
  const bar = page.getByText("Introducing Caterly by Platterly, built to run your catering business from enquiry to event.");
  await expect(bar).toBeVisible();
  await page.getByRole("button", { name: "Close announcement" }).click();
  await expect(bar).toHaveCount(0);
  await page.goto("/about/");
  await expect(bar).toHaveCount(0);
  await page.reload();
  await expect(bar).toHaveCount(0);
});

test("the announcement bar is left out on the page it links to", async ({ page }) => {
  await page.goto("/caterly/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Close announcement" })).toHaveCount(0);
  await page.goto("/about/");
  await expect(page.getByRole("button", { name: "Close announcement" })).toBeVisible();
});

test("page data: the company's legal name, address and phone, one id shared by the pages, and a price for each billing period", async ({ page }) => {
  const data = (type: string) => page.evaluate((t) => [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent ?? "{}")).find((d) => d["@type"] === t), type);
  const id = "https://platterly.in/#organization";
  await page.goto("/caterly/");
  expect(await data("Organization")).toMatchObject({ "@id": id, legalName: "Fragen Network Private Limited", telephone: "+91 7624964646", address: { addressLocality: "Bengaluru", postalCode: "560078", addressCountry: "IN" } });
  const app = await data("SoftwareApplication");
  expect(app.publisher).toEqual({ "@id": id });
  expect(app.offers.map((o: { name: string; price: string; priceSpecification?: { unitCode: string } }) => [o.name, o.price, o.priceSpecification?.unitCode])).toEqual([["Free Trial", "0", undefined], ["Premium (monthly)", "3000", "MON"], ["Premium (yearly)", "33000", "ANN"]]);
  await page.goto("/blog/plan-a-multi-day-wedding-menu/");
  await expect(page).toHaveTitle("How to plan a multi-day wedding menu without losing track"); // no " | Platterly": search results cut it off
  expect((await data("BlogPosting")).publisher["@id"]).toBe(id);
});

test("browsers and search engines that ask for /favicon.ico get one", async ({ page, request }) => {
  expect((await request.get("/favicon.ico")).ok()).toBe(true);
  await page.goto("/");
  await expect(page.locator('link[rel="icon"][href*="favicon.ico"]')).toHaveCount(1);
  await expect(page.locator('link[rel="icon"][href*="platterly-mark.svg"]')).toHaveCount(1);
});

test("choosing Catering from the Product menu loads the page at the top, at the top of the page and further down", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const scroll of [0, 3000]) {
    await page.goto("/");
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), scroll);
    const bar = page.getByRole("banner");
    await bar.getByRole("button", { name: "Product" }).hover();
    await bar.getByRole("link", { name: /Caterly by Platterly/ }).click();
    await expect(page).toHaveURL(/\/caterly\/$/);
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 5000 }).toBeLessThanOrEqual(1);
    await page.waitForTimeout(700); // and it stays there
    expect(await page.evaluate(() => Math.round(window.scrollY))).toBeLessThanOrEqual(1);
  }
});

test("the four step cards have gradient panels of exactly the same height", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const cards = page.locator("ol.mt-14 > li");
  await cards.first().scrollIntoViewIfNeeded();
  const heights = await cards.evaluateAll((els) => els.map((el) => Math.round(el.querySelector("[class*='cw-']")!.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);
  const tops = await cards.evaluateAll((els) => els.map((el) => Math.round(el.querySelector("[class*='cw-']")!.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
});

test("Calendly's look: midnight buttons, one palette on every page, and the product colour only on the product's own icon", async ({ page, request }) => {
  const MIDNIGHT = "rgb(7, 26, 49)";
  const token = (locator: ReturnType<Page["locator"]>, name: string) => locator.evaluate((el, n) => getComputedStyle(el).getPropertyValue(n).trim(), name);
  await page.goto("/");
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "Get Started", exact: true })).toHaveCSS("background-color", MIDNIGHT);
  await expect(page.getByRole("main").getByRole("link", { name: "Start your 7-day free trial" }).first()).toHaveCSS("background-color", MIDNIGHT);
  expect(await header.getByRole("link", { name: "Get Started", exact: true }).evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThan(100); // a full pill, not the 8px corners of the page buttons
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-size", "72px");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-weight", "500");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(252, 251, 248)");
  expect(await (await request.get("/platterly-mark.svg")).text()).toContain("#f26a21"); // the Platterly mark is its own orange
  // the Product menu shows Caterly with its own logo (the app's mark), not a coloured tile
  await header.getByRole("button", { name: "Product" }).click();
  await expect(header.getByRole("link", { name: /Caterly by Platterly/ }).locator("img").first()).toHaveAttribute("src", "/caterly-mark.png");
  // the product page keeps the main palette: midnight buttons and the same orange family; the tile is the app's #ff6900
  await page.goto("/caterly/");
  expect(await token(page.locator("main"), "--color-accent")).toBe("#ffb067");
  await expect(page.getByRole("main").getByRole("link", { name: "Start your 7-day free trial" }).first()).toHaveCSS("background-color", MIDNIGHT);
  await expect(page.locator("main img[src='/caterly-mark.png']").first()).toBeVisible();
  await page.goto("/talk-to-us/");
  await expect(page.getByRole("button", { name: "Request a call" })).toHaveCSS("background-color", MIDNIGHT);
});

test("width: the gradient runs edge to edge, the footer is 24px in from each edge, and the pill is centred, at any width", async ({ page }) => {
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/");
    const panel = await page.locator('section[aria-labelledby="hero"] > div').boundingBox();
    expect(Math.round(panel!.x), `gradient left at ${width}`).toBe(0);
    expect(Math.round(panel!.width), `gradient width at ${width}`).toBe(width);
    const footer = await page.getByRole("contentinfo").locator("> div").boundingBox();
    expect(Math.round(footer!.width), `footer width at ${width}`).toBe(width - 48);
    const pill = await page.getByRole("banner").locator("> div").first().boundingBox();
    expect(Math.abs(pill!.x + pill!.width / 2 - width / 2), `pill centre at ${width}`).toBeLessThan(2);
  }
});

test("menu: Product and Resources only, with Discover and Support inside Resources", async ({ page }) => {
  await page.goto("/");
  const header = page.getByRole("banner");
  await expect(header.getByRole("button", { name: "Solutions" })).toHaveCount(0);
  await expect(header.getByRole("link", { name: "Pricing" })).toHaveCount(0);
  await header.getByRole("button", { name: "Resources" }).click();
  await expect(header.getByText("Discover", { exact: true })).toBeVisible();
  await expect(header.getByText("Support", { exact: true })).toBeVisible();
  await expect(header.getByRole("link", { name: "About Platterly" })).toBeVisible();
  await expect(header.getByRole("link", { name: "Contact us" })).toHaveAttribute("href", "/contact/");
  await expect(header.getByRole("link", { name: "Blog" })).toHaveAttribute("href", "/blog/");
});

test("header: one white pill floats over the top of the hero and stays in view as the page scrolls", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/about/");
  const bar = page.getByRole("banner");
  const pill = bar.locator("> div").first();
  const before = await pill.boundingBox();
  expect(before!.height).toBe(56);
  expect(before!.width).toBeLessThanOrEqual(920);
  expect(Math.abs(before!.x + before!.width / 2 - 720)).toBeLessThan(2); // centred
  expect(await pill.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThan(100); // fully rounded
  await expect(page.locator(".floating-nav")).toHaveCount(0); // no second bar
  // the hero starts at the very top: the pill sits on the gradient and takes no room of its own
  const hero = await page.locator("#page-title").locator("xpath=..").boundingBox();
  expect(hero!.y).toBeLessThanOrEqual(before!.y);
  await page.evaluate(() => window.scrollTo({ top: 1200, behavior: "instant" }));
  const after = await pill.boundingBox();
  expect(Math.round(after!.y)).toBe(16);
  await expect(bar.getByRole("link", { name: "Get Started", exact: true })).toHaveCSS("background-color", "rgb(7, 26, 49)");
});

test("the product card sits on the hero gradient, does not pin or grow, and says what Catering is", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const card = page.getByRole("group", { name: "Products" }).locator("xpath=..");
  await expect(card.getByRole("heading", { name: "Run your catering business from one place." })).toBeVisible();
  // no steps: no step names, no tabs
  for (const step of ["Orders", "Menu planning", "Kitchen", "Payments"]) await expect(card.getByRole("button", { name: step })).toHaveCount(0);
  await expect(page.getByRole("tablist")).toHaveCount(0);
  // the Catering icon is Caterly's own logo; the card links to the product page
  await expect(card.getByRole("group", { name: "Products" }).locator("img[src='/caterly-mark.png']").first()).toBeVisible();
  await expect(card.getByRole("link", { name: /Learn more/ })).toHaveAttribute("href", "/caterly/");
  // nothing pins: the page's own scroll position is the only thing that moves it
  await expect(page.locator(".scene-pinned")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo({ top: 500, behavior: "instant" }));
  await expect(page.locator("html")).not.toHaveAttribute("data-pinned", "true");
});

test("the three step cards are equal, and every card shows its text without hovering", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const cards = page.locator("ol.mt-14 > li");
  await cards.first().scrollIntoViewIfNeeded();
  await expect(cards).toHaveCount(3);
  const boxes = await Promise.all((await cards.all()).map((c) => c.boundingBox()));
  expect(Math.abs(boxes[0]!.width - boxes[1]!.width)).toBeLessThan(2);
  expect(Math.abs(boxes[1]!.width - boxes[2]!.width)).toBeLessThan(2);
  expect(Math.abs(boxes[0]!.height - boxes[2]!.height)).toBeLessThan(2);
  for (const card of await cards.all()) await expect(card).toHaveCSS("opacity", "1");
  for (const text of ["Keep every enquiry, customer and event together", "Plan the menu, run the kitchen", "Know what is booked"]) await expect(page.getByText(text)).toBeVisible();
});

test("home: a plain chapter about Catering: the list, one picture, a button to the product page and a product tile", async ({ page }) => {
  await page.goto("/");
  const chapter = page.locator("section", { has: page.locator("#catering-chapter") });
  await chapter.scrollIntoViewIfNeeded();
  await expect(chapter.getByRole("heading", { name: "Meet Caterly by Platterly." })).toBeVisible();
  await expect(chapter.getByText("Caterly by Platterly").first()).toBeVisible();
  await expect(chapter.getByRole("link", { name: "Explore Caterly" })).toHaveAttribute("href", /\/caterly\//);
  await expect(chapter.getByRole("img")).toHaveCount(1); // the one screen (the product tile beside the label has no alt text: it is decoration)
  for (const text of ["Events and calendar", "Menus customers approve", "A board for the kitchen", "Payments and invoices"]) await expect(chapter.getByText(text, { exact: true })).toBeVisible();
  await expect(chapter.locator("img[src='/caterly-mark.png']").first()).toBeVisible();
  await expect(chapter.getByRole("button")).toHaveCount(0); // nothing opens or slides
});

test("home: a blog band shows the three newest posts and links to the blog", async ({ page }) => {
  await page.goto("/");
  const band = page.locator("section", { has: page.locator("#blog") });
  await band.scrollIntoViewIfNeeded();
  await expect(band.getByRole("heading", { name: "Short reads for busy caterers" })).toBeVisible();
  await expect(band.locator("ul > li")).toHaveCount(3);
  await expect(band.locator("ul > li a").first()).toHaveAttribute("href", /\/blog\/.+\//);
  await expect(band.getByRole("link", { name: "View all posts" })).toHaveAttribute("href", "/blog/");
});

test("home: a trust strip with four facts and a link to the Security page", async ({ page }) => {
  await page.goto("/");
  const band = page.locator("section", { has: page.locator("#trust") });
  await band.scrollIntoViewIfNeeded();
  await expect(band.getByRole("heading", { name: "Your kitchen's data, kept safe" })).toBeVisible();
  await expect(band.locator("ul > li")).toHaveCount(4);
  await expect(band.getByRole("link", { name: /How we keep it safe/ })).toHaveAttribute("href", "/security/");
});

test("the Catering closing band is just the heading, copy and its two buttons", async ({ page }) => {
  await page.goto("/caterly/");
  const band = page.locator("section", { has: page.locator("#final") });
  await band.scrollIntoViewIfNeeded();
  await expect(band.getByRole("heading", { name: "Your next event shouldn't start with another spreadsheet." })).toBeVisible();
  await expect(band.getByRole("link", { name: /Start your 7-day free trial/ })).toBeVisible();
  await expect(band.getByRole("link", { name: "Book a demo" })).toBeVisible();
  await expect(band.locator("figure")).toHaveCount(0);
  await expect(band.locator("img")).toHaveCount(0);
});

test("the footer has Products, Discover, Support and Follow us, and no Features group", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  for (const group of ["Products", "Discover", "Support", "Follow us"]) await expect(footer.getByRole("navigation", { name: group }).or(footer.getByText(group, { exact: true })).first()).toBeVisible();
  const follow = footer.getByRole("navigation", { name: "Follow us" });
  for (const [name, href] of [["Facebook", "https://www.facebook.com/platterlyindia"], ["Instagram", "https://www.instagram.com/platterlyindia/"], ["LinkedIn", "https://www.linkedin.com/company/getplatterly"]]) {
    await expect(follow.getByRole("link", { name })).toHaveAttribute("href", href);
    await expect(follow.getByRole("link", { name })).toHaveAttribute("target", "_blank");
  }
  await expect(footer.getByText("Features", { exact: true })).toHaveCount(0);
  await expect(footer.getByText("Solutions")).toHaveCount(0);
  await expect(footer.getByText("Pricing")).toHaveCount(0);
});

test("the Catering feature list opens one feature at a time with its real screen", async ({ page }) => {
  await page.goto("/caterly/");
  const section = page.locator("section", { has: page.getByRole("heading", { name: "Everything your catering team needs." }) });
  const events = section.getByRole("button", { name: "Events" });
  await expect(events).toHaveAttribute("aria-expanded", "true");
  await section.getByRole("button", { name: "Payments" }).click();
  await expect(section.getByRole("button", { name: "Payments" })).toHaveAttribute("aria-expanded", "true");
  await expect(events).toHaveAttribute("aria-expanded", "false");
  await expect(section.getByText("Track payment status and outstanding amounts.")).toBeVisible();
  await expect(section.getByRole("img", { name: /Payments in Caterly/ }).locator("visible=true").first()).toBeVisible(); // the real Payments screen
});

test("motion: sections reveal on scroll, and reduced motion or no scripts show everything at once", async ({ page, browser }) => {
  await page.goto("/");
  const reveal = page.locator("#steps").locator("xpath=ancestor::div[contains(@class,'reveal')]").first();
  await expect(reveal).not.toHaveClass(/\bin\b/);
  await reveal.scrollIntoViewIfNeeded();
  await expect(reveal).toHaveClass(/\bin\b/);
  await expect(reveal).toHaveCSS("opacity", "1");

  const calm = await browser.newContext({ reducedMotion: "reduce" });
  const still = await calm.newPage();
  await still.goto("/");
  await expect(still.locator("#steps").locator("xpath=ancestor::div[contains(@class,'reveal')]").first()).toHaveCSS("opacity", "1");
  await calm.close();

  const bare = await browser.newContext({ javaScriptEnabled: false });
  const plain = await bare.newPage();
  await plain.goto("/caterly/");
  await expect(plain.locator("#how")).toBeVisible();
  await expect(plain.locator(".reveal").first()).toHaveCSS("opacity", "1");
  await bare.close();
});

test("home: the platform band shows what is live and what is next, and only Catering links anywhere", async ({ page }) => {
  await page.goto("/");
  const band = page.locator("section[aria-labelledby=platform]");
  await band.scrollIntoViewIfNeeded();
  await expect(band.getByRole("heading", { name: /Caterly is where we start/ })).toBeVisible();
  const cards = band.locator("ul.md\\:grid-cols-3 > li");
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toContainText("Live now");
  await expect(cards.first().getByRole("link", { name: /Explore Caterly/ })).toHaveAttribute("href", /\/caterly\//);
  await expect(cards.nth(1)).toContainText("Rivo");
  await expect(cards.nth(1)).toContainText("Coming soon");
  await expect(cards.nth(2)).toContainText("Coming soon");
  // only Catering links anywhere: the card's arrow and the "Explore Caterly" link under the heading
  await expect(cards.locator("a")).toHaveCount(1);
  await expect(band.getByRole("button")).toHaveCount(0); // nothing slides or opens
});

test("with no analytics script from Ops, there is no cookie notice and no Cookie settings link", async ({ page }) => {
  for (const path of ["/", "/privacy/", "/cookie-policy/"]) {
    await page.goto(path);
    await expect(page.getByTestId("cookie-notice")).toHaveCount(0);
    await expect(page.getByTestId("cookie-settings")).toHaveCount(0);
    await expect(page.getByTestId("cookie-do-not-sell")).toHaveCount(0);
  }
});

test("the privacy policy covers India, the EU and California, and names the grievance officer; the cookie policy names the ad tools", async ({ page }) => {
  await page.goto("/privacy/");
  await expect(page.getByText("Digital Personal Data Protection Act, 2023").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /European Economic Area/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /California/ })).toBeVisible();
  await expect(page.getByText("Grievance Officer: Anoop Jalota, Founder")).toBeVisible();
  await expect(page.getByText(/Global Privacy Control/).first()).toBeVisible();
  await page.goto("/cookie-policy/");
  await expect(page.getByText(/Google Tag Manager loads on every visit/).first()).toBeVisible();
  await expect(page.getByText(/Meta Pixel/).first()).toBeVisible();
  await expect(page.getByText("We do not use third-party advertising networks")).toHaveCount(0);
});

test("long policy texts are readable on phones and desktops after scrolling to the end (#172)", async ({ page }) => {
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    for (const path of ["/privacy/", "/terms/", "/cookie-policy/"]) {
      await page.goto(path);
      await page.evaluate(async () => {
        for (let y = 0; y <= document.documentElement.scrollHeight; y += 300) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 50));
        }
      });
      // toBeVisible ignores opacity, so read it: a fade-in waiting for 15% of a very tall article never fired
      await expect.poll(() => page.locator("article.prose-legal").evaluate((el) => getComputedStyle(el).opacity), { message: `${path} at ${width}` }).toBe("1");
    }
  }
});

test("a blog post's text shows at once on phones and desktops, without scrolling (#175)", async ({ page }) => {
  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    await page.goto("/blog/plan-a-multi-day-wedding-menu/");
    // no scroll on purpose: the old fade-in waited for 15% of the text to be on screen, which a long post never reaches
    await expect.poll(() => page.locator("article .prose-legal").evaluate((el) => getComputedStyle(el).opacity), { message: `at ${width}` }).toBe("1");
  }
});

test("the WhatsApp button uses the phone number when there is no WhatsApp number", async ({ page }) => {
  await page.goto("/");
  const link = page.getByRole("link", { name: "Chat with Platterly on WhatsApp" });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", /^https:\/\/wa\.me\/917624964646\?text=/);
});
