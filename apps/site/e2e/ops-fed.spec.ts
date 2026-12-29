import { test, expect } from "@playwright/test";

/**
 * The site built from an Ops content bundle: e2e/fixtures/ops-bundle.json stands in for what Platterly Ops sends (contract section 26),
 * with fixed values that differ from the repo's own files. Run with `npm run test:e2e:ops-fed` (builds from the fixture, runs this,
 * then rebuilds the site from the repo's files). The fallback suite, site.spec.ts, checks the files in this repo.
 */

test("the notice bar shows the Ops text, closes, and stays closed", async ({ page }) => {
  await page.goto("/");
  const bar = page.getByText("Fixture notice: Caterly by Platterly is open for every catering kitchen.");
  await expect(bar).toBeVisible();
  await page.getByRole("button", { name: "Close announcement" }).click();
  await expect(bar).toHaveCount(0);
  await page.goto("/about/");
  await expect(bar).toHaveCount(0);
});

test("Contact shows the Ops details: email, phone, WhatsApp, hours and address", async ({ page }) => {
  await page.goto("/contact/");
  const channels = page.getByRole("list").filter({ has: page.getByRole("heading", { name: "Email" }) });
  await expect(channels.getByRole("link", { name: "fixture-hello@example.test" })).toHaveAttribute("href", "mailto:fixture-hello@example.test");
  await expect(channels.getByRole("heading", { name: "Phone" })).toBeVisible();
  await expect(channels.getByRole("link", { name: "+91 98000 00001" })).toHaveAttribute("href", "tel:+919800000001");
  await expect(channels.getByRole("heading", { name: "WhatsApp" })).toBeVisible();
  await expect(channels.getByRole("link", { name: "+91 98000 00002" })).toHaveAttribute("href", "https://wa.me/919800000002");
  await expect(page.getByText("Fixture hours: Mon to Fri, 9 AM to 6 PM")).toBeVisible();
  await expect(page.getByText("Fixture Street 1")).toBeVisible();
});

test("Catering pricing shows the trial and the priced plans from Ops, and no plan without a price", async ({ page }) => {
  await page.goto("/caterly/");
  const pricing = page.locator("section", { has: page.getByRole("heading", { name: "Simple plans for growing caterers" }) });
  await expect(pricing.getByRole("heading", { level: 3 })).toHaveText(["Free Trial", "Fixture Basic", "Fixture Plus"]);
  await expect(pricing).toContainText("for 14 days");
  await expect(pricing).toContainText("GST (18%) is added at checkout");
  const basic = pricing.locator("div.lift", { has: page.getByRole("heading", { name: "Fixture Basic" }) });
  await expect(basic).toContainText("₹1,500");
  await expect(basic).toContainText("or ₹15,000 a year + GST, which saves ₹3,000");
  await expect(basic).toContainText("Fixture basic text.");
  await expect(basic).toContainText("Fixture feature A");
  await expect(basic).toContainText("Fixture feature B");
  const plus = pricing.locator("div.lift", { has: page.getByRole("heading", { name: "Fixture Plus" }) });
  await expect(plus).toContainText("₹4,999");
  await expect(plus).not.toContainText("a year");
  await expect(pricing).not.toContainText("Fixture Hidden");
  // Only the plan Ops marks featured carries the badge; the trial and the other paid plan do not.
  await expect(pricing.getByText("Most popular")).toHaveCount(1);
  await expect(plus.getByText("Most popular")).toBeVisible();
  await expect(basic.getByText("Most popular")).toHaveCount(0);
  await expect(pricing).not.toContainText("Premium"); // the repo's own typed-in Premium card must not leak into an Ops-fed build
});

test("the pricing offers in the page data follow the Ops plans", async ({ page }) => {
  await page.goto("/caterly/");
  const offers = await page.evaluate(() => {
    const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent ?? "{}"));
    return (ld.find((d) => d["@type"] === "SoftwareApplication")?.offers ?? []).map((o: { name: string; price: string }) => `${o.name}=${o.price}`);
  });
  expect(offers).toEqual(["Free Trial=0", "Fixture Basic (monthly)=1500", "Fixture Basic (yearly)=15000", "Fixture Plus (monthly)=4999"]);
});

test("the pricing cards fit a phone: one column, nothing wider than the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/caterly/");
  const pricing = page.locator("#pricing");
  await pricing.scrollIntoViewIfNeeded();
  const cards = pricing.getByRole("heading", { level: 3 });
  await expect(cards).toHaveCount(3);
  const lefts = await cards.evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().left))).size);
  expect(lefts).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
});

test("the blog and What's new come from the Ops content too", async ({ page }) => {
  await page.goto("/blog/");
  await expect(page.getByRole("link", { name: /Fixture post/ })).toBeVisible();
  await page.goto("/whats-new/");
  await expect(page.getByRole("heading", { name: "Fixture release" })).toBeVisible();
});

test("a post names its author: byline link, author box, author page, Google's author data (a team is not a person) and the sitemap", async ({ page, request }) => {
  await page.goto("/blog/fixture-post/");
  const byline = page.locator("article header").getByRole("link", { name: "The Platterly team" });
  await expect(byline).toHaveAttribute("href", "/blog/author/the-platterly-team/");
  const box = page.getByRole("region", { name: "About the author" });
  await expect(box).toContainText("Written by");
  await expect(box).toContainText("Fixture role, Platterly");
  await expect(box).toContainText("Fixture bio: we build tools for catering kitchens.");
  await expect(box.getByRole("link", { name: /on LinkedIn/ })).toHaveAttribute("href", "https://www.linkedin.com/company/fixture-platterly");
  const author = await page.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent ?? "{}")).find((d) => d["@type"] === "BlogPosting")?.author);
  expect(author).toMatchObject({ "@type": "Organization", name: "The Platterly team", sameAs: ["https://www.linkedin.com/company/fixture-platterly"] });
  expect(author).not.toHaveProperty("jobTitle");
  expect(author).not.toHaveProperty("image"); // no photo in Ops: no empty field

  await byline.click();
  await expect(page).toHaveURL(/\/blog\/author\/the-platterly-team\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "The Platterly team" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Fixture post/ })).toBeVisible();

  // An author with no posts, role or LinkedIn still gets a page, with nothing empty on it.
  await page.goto("/blog/author/fixture-writer/");
  await expect(page.getByRole("heading", { level: 1, name: "Fixture Writer" })).toBeVisible();
  await expect(page.getByText("No posts yet.")).toBeVisible();
  // The footer's own Platterly LinkedIn link stays; the author's section has none.
  await expect(page.getByRole("region", { name: "Fixture Writer" }).getByRole("link", { name: /LinkedIn/ })).toHaveCount(0);
  await page.goto("/blog/author/the-platterly-team/");
  await expect(page.getByRole("region", { name: "The Platterly team" }).getByRole("link", { name: /on LinkedIn/ })).toHaveCount(1);

  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/blog/author/the-platterly-team/</loc>");
  expect(sitemap).toContain("/blog/author/fixture-writer/</loc>");
});

test.describe("scripts: what Ops saved runs by kind, in its place, and only after the visitor chooses", () => {
  type W = { __fixtureAnalytics?: number; __fixtureMarketing?: number; __fixtureOff?: number; __fixtureTm?: number; __where?: string[] };
  const read = <K extends keyof W>(page: import("@playwright/test").Page, key: K) => page.evaluate((k) => (window as unknown as W)[k as keyof W] ?? 0, key);
  const cookie = (page: import("@playwright/test").Page, name: string) => page.evaluate((n) => document.cookie.includes(`${n}=1`), name);

  test("the notice names each tool by kind, essential scripts already ran in their places, nothing else did", async ({ page }) => {
    await page.goto("/");
    const notice = page.getByTestId("cookie-notice");
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("Fixture Analytics (counts visits)");
    await expect(notice).toContainText("Fixture Pixel (measures our adverts)");
    await expect(notice).not.toContainText("Fixture Off");
    await expect(notice).not.toContainText("Fixture head");
    // Head, start of body and footer each ran where the box said.
    await expect.poll(() => page.evaluate(() => [...((window as unknown as W).__where ?? [])].sort())).toEqual(["body:true", "footer:true", "head:HEAD"]);
    expect(await read(page, "__fixtureAnalytics")).toBe(0);
    expect(await read(page, "__fixtureMarketing")).toBe(0);
    expect(await read(page, "__fixtureOff")).toBe(0);
  });

  test("Accept all runs both kinds in their places, is remembered, and the switched-off script never runs", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("cookie-accept").click();
    await expect(page.getByTestId("cookie-notice")).toHaveCount(0);
    await expect.poll(() => read(page, "__fixtureAnalytics")).toBe(1);
    await expect.poll(() => read(page, "__fixtureMarketing")).toBe(1);
    expect(await cookie(page, "_ga_fixture")).toBe(true);
    expect(await cookie(page, "_fbp_fixture")).toBe(true);
    // The pixel's <noscript> block is not run: no image appears.
    await expect(page.locator("img[src*='example.test']")).toHaveCount(0);
    expect(await read(page, "__fixtureOff")).toBe(0);

    await page.goto("/about/");
    await expect(page.getByTestId("cookie-notice")).toHaveCount(0);
    await expect.poll(() => read(page, "__fixtureAnalytics")).toBe(1);
    await expect.poll(() => read(page, "__fixtureMarketing")).toBe(1);
  });

  test("a visitor can accept analytics and decline marketing", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("cookie-analytics").check();
    await page.getByTestId("cookie-save").click();
    await expect(page.getByTestId("cookie-notice")).toHaveCount(0);
    await expect.poll(() => read(page, "__fixtureAnalytics")).toBe(1);
    expect(await read(page, "__fixtureMarketing")).toBe(0);
    expect(await cookie(page, "_fbp_fixture")).toBe(false);
    await page.goto("/contact/");
    await expect(page.getByTestId("cookie-notice")).toHaveCount(0);
    await expect.poll(() => read(page, "__fixtureAnalytics")).toBe(1);
    expect(await read(page, "__fixtureMarketing")).toBe(0);
  });

  test("Decline all runs nothing, is remembered, and Cookie settings in the footer asks again", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("cookie-decline").click();
    await expect(page.getByTestId("cookie-notice")).toHaveCount(0);
    expect(await read(page, "__fixtureAnalytics")).toBe(0);
    expect(await read(page, "__fixtureMarketing")).toBe(0);

    await page.goto("/contact/");
    await expect(page.getByTestId("cookie-notice")).toHaveCount(0);
    expect(await read(page, "__fixtureAnalytics")).toBe(0);

    await page.getByTestId("cookie-settings").click();
    await expect(page.getByTestId("cookie-notice")).toBeVisible();
    await page.getByTestId("cookie-accept").click();
    await expect.poll(() => read(page, "__fixtureMarketing")).toBe(1);
  });

  test("changing from Accept to Decline removes both tools' cookies and stops their scripts", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("cookie-accept").click();
    await expect.poll(() => cookie(page, "_ga_fixture")).toBe(true);
    await expect.poll(() => cookie(page, "_fbp_fixture")).toBe(true);
    await page.getByTestId("cookie-settings").click();
    await page.getByTestId("cookie-decline").click();
    await page.waitForLoadState("load");
    await expect.poll(() => cookie(page, "_ga_fixture")).toBe(false);
    expect(await cookie(page, "_fbp_fixture")).toBe(false);
    expect(await read(page, "__fixtureAnalytics")).toBe(0);
    expect(await read(page, "__fixtureMarketing")).toBe(0);
  });

  test("the Cookie Policy lists the same tools, and not the one that is off or the essential ones", async ({ page }) => {
    await page.goto("/cookie-policy/");
    const row = (name: string) => page.getByRole("row", { name });
    await expect(row(/Fixture Analytics.*Analytics.*counts visits.*_ga/)).toBeVisible();
    await expect(row(/Fixture Pixel.*Marketing.*measures our adverts.*_fbp/)).toBeVisible();
    await expect(row(/Fixture Tag Manager.*Tag manager.*loads our tags.*_tm/)).toBeVisible();
    await expect(page.getByRole("cell", { name: "Fixture Off" })).toHaveCount(0);
    await expect(page.getByRole("cell", { name: "Fixture head" })).toHaveCount(0);
  });
});

test.describe("tag manager: runs on every visit, and Google Consent Mode tells it what the visitor chose", () => {
  type Entry = unknown[] | Record<string, unknown>;
  type W = { __fixtureTm?: number; __fixtureAnalytics?: number; __fixtureMarketing?: number; __tmSeen?: Entry[]; dataLayer?: unknown[]; __mark?: number };
  const tm = (page: import("@playwright/test").Page) => page.evaluate(() => (window as unknown as W).__fixtureTm ?? 0);
  /** What the tag manager found in the dataLayer when it ran: gtag() calls as ["args", ...], events as objects. */
  const seen = (page: import("@playwright/test").Page) => page.evaluate(() => (window as unknown as W).__tmSeen ?? []);
  /** The dataLayer now, in the same form. */
  const layer = (page: import("@playwright/test").Page) =>
    page.evaluate(() => ((window as unknown as W).dataLayer ?? []).map((e) => (Object.prototype.toString.call(e) === "[object Arguments]" ? ["args", ...Array.from(e as ArrayLike<unknown>)] : e)));
  const denied = { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "denied" };

  test("before any choice it runs once, after a Consent Mode default that denies everything, and the notice names it under both kinds", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("cookie-notice")).toBeVisible();
    await expect.poll(() => tm(page)).toBe(1);
    // gtag() pushes `arguments`, never a plain array: Tag Manager ignores consent commands in any other form.
    expect((await seen(page))[0]).toEqual(["args", "consent", "default", denied]);
    expect((await seen(page)).some((e) => Array.isArray(e) && e[2] === "update")).toBe(false);
    expect(await page.getByTestId("cookie-notice").getByText(/Fixture Tag Manager \(loads our tags\)/).count()).toBe(2);
    await expect(page.getByTestId("cookie-notice")).toContainText("Only Fixture Tag Manager loads on every visit, to count visits without cookies.");
  });

  test("accepting analytics only: analytics granted, ads denied, then the consent event, without running the tag manager again", async ({ page }) => {
    await page.goto("/");
    await expect.poll(() => tm(page)).toBe(1);
    await page.getByTestId("cookie-analytics").check();
    await page.getByTestId("cookie-save").click();
    await expect(page.getByTestId("cookie-notice")).toHaveCount(0);
    await expect.poll(() => layer(page)).toContainEqual(["args", "consent", "update", { ...denied, analytics_storage: "granted" }]);
    expect(await layer(page)).toContainEqual({ event: "platterly_consent", analytics: true, marketing: false });
    expect(await tm(page)).toBe(1);
  });

  test("a returning visitor's choice reaches the tag manager before it loads", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("cookie-accept").click();
    await page.goto("/about/");
    await expect.poll(() => tm(page)).toBe(1);
    const granted = { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted", analytics_storage: "granted" };
    expect(await seen(page)).toEqual(expect.arrayContaining([["args", "consent", "default", denied], ["args", "consent", "update", granted], { event: "platterly_consent", analytics: true, marketing: true }]));
  });

  test("declining on a first visit does not reload the page", async ({ page }) => {
    await page.goto("/");
    await expect.poll(() => tm(page)).toBe(1);
    await page.evaluate(() => { (window as unknown as W).__mark = 1; });
    await page.getByTestId("cookie-decline").click();
    await expect(page.getByTestId("cookie-notice")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as W).__mark)).toBe(1);
    expect(await layer(page)).toContainEqual({ event: "platterly_consent", analytics: false, marketing: false });
  });

  test("Global Privacy Control: the notice says so, Accept all keeps Marketing off, and ticking Marketing still opts in", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true }));
    await page.goto("/");
    await expect(page.getByTestId("cookie-gpc")).toContainText("Your browser asked us not to share your data");
    await page.getByTestId("cookie-accept").click();
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__fixtureAnalytics ?? 0)).toBe(1);
    expect(await page.evaluate(() => (window as unknown as W).__fixtureMarketing ?? 0)).toBe(0);
    await page.getByTestId("cookie-settings").click();
    await page.getByTestId("cookie-marketing").check();
    await page.getByTestId("cookie-save").click();
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__fixtureMarketing ?? 0)).toBe(1);
  });

  test("without Global Privacy Control there is no such line", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("cookie-notice")).toBeVisible();
    await expect(page.getByTestId("cookie-gpc")).toHaveCount(0);
  });

  test("the choice is asked again after 12 months, when a tool is added, and for a choice saved before dates were kept", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("cookie-accept").click();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("platterly-consent") ?? "{}"));
    expect(saved).toMatchObject({ analytics: true, marketing: true, v: expect.any(String), at: expect.any(String) });

    const store = (value: object) => page.evaluate((v) => localStorage.setItem("platterly-consent", JSON.stringify(v)), value);
    const asksAgain = async () => {
      await page.goto("/about/");
      await expect(page.getByTestId("cookie-notice")).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as W).__fixtureAnalytics ?? 0)).toBe(0);
    };
    await store({ ...saved, at: new Date(Date.now() - 396 * 24 * 60 * 60 * 1000).toISOString() });
    await asksAgain();
    await store({ ...saved, v: "an-older-list" });
    await asksAgain();
    await store({ analytics: true, marketing: true });
    await asksAgain();

    await store(saved);
    await page.goto("/about/");
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__fixtureAnalytics ?? 0)).toBe(1);
    await expect(page.getByTestId("cookie-notice")).toHaveCount(0);
  });

  test("the footer's Do Not Sell or Share link opens the choice again", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("cookie-decline").click();
    await expect(page.getByTestId("cookie-notice")).toHaveCount(0);
    await page.getByTestId("cookie-do-not-sell").click();
    await expect(page.getByTestId("cookie-notice")).toBeVisible();
    await expect(page.getByTestId("cookie-do-not-sell")).toHaveText("Do Not Sell or Share My Personal Information");
  });
});

test.describe("WhatsApp button: bottom right, to the Contact WhatsApp number, with a pre-written message", () => {
  const link = (page: import("@playwright/test").Page) => page.getByRole("link", { name: "Chat with Platterly on WhatsApp" });
  const message = async (page: import("@playwright/test").Page) => {
    const href = (await link(page).getAttribute("href")) ?? "";
    expect(href).toMatch(/^https:\/\/wa\.me\/919800000002\?text=/);
    return decodeURIComponent(href.split("?text=")[1]);
  };

  test("hidden while the cookie notice is open, then fixed at the bottom right, naming the page the visitor is on", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("cookie-notice")).toBeVisible();
    await expect(link(page)).toHaveCount(0);
    await page.getByTestId("cookie-decline").click();
    await expect(link(page)).toBeVisible();
    expect(await message(page)).toBe("Hi Platterly! I'm on your website and I'd like to know how Caterly can help my catering business.");
    const box = (await link(page).boundingBox())!;
    const view = page.viewportSize()!;
    expect(view.width - (box.x + box.width)).toBeLessThan(40);
    expect(view.height - (box.y + box.height)).toBeLessThan(40);

    await page.goto("/about/");
    const title = (await page.title()).split(" | ")[0];
    expect(await message(page)).toBe(`Hi Platterly! I'm on your "${title}" page and I'd like to know how Caterly can help my catering business.`);
    // It stays put while the page scrolls.
    await page.mouse.wheel(0, 1500);
    await expect.poll(async () => (await link(page).boundingBox())?.y).toBe(box.y);
  });

  test("a greeting pops up after a few seconds, closes, and stays closed for the visit", async ({ page }) => {
    await page.clock.install();
    await page.goto("/");
    await page.getByTestId("cookie-decline").click();
    const bubble = page.getByTestId("whatsapp-bubble");
    await expect(bubble).toHaveCount(0);
    await page.clock.runFor(4500);
    await expect(bubble).toContainText("Want a quick Caterly demo?");
    await page.getByRole("button", { name: "Close message" }).focus();
    await page.keyboard.press("Enter");
    await expect(bubble).toHaveCount(0);
    await expect(link(page)).toBeFocused();
    await page.goto("/contact/");
    await page.clock.runFor(10_000);
    await expect(link(page)).toBeVisible();
    await expect(bubble).toHaveCount(0);
  });

  test("a click tells the tag manager, and opens WhatsApp in a new tab", async ({ page, context }) => {
    await context.route("https://wa.me/**", (route) => route.fulfill({ body: "whatsapp" }));
    await page.goto("/");
    await page.getByTestId("cookie-decline").click();
    const tab = context.waitForEvent("page");
    await link(page).click();
    expect((await tab).url()).toMatch(/^https:\/\/wa\.me\/919800000002\?text=/);
    const events = await page.evaluate(() => ((window as unknown as { dataLayer?: unknown[] }).dataLayer ?? []).filter((e) => (e as { event?: string }).event === "whatsapp_click"));
    expect(events).toEqual([{ event: "whatsapp_click", page: "/" }]);
  });
});
