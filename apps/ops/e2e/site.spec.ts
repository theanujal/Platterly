import { createHmac, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import pg from "../node_modules/pg/lib/index.js";

const EMAIL = `e2e-site-${randomBytes(4).toString("hex")}@platterly.local`;
const PASSWORD = "E2e-Only-Pass-2026";
const SLUG = `e2e-post-${randomBytes(3).toString("hex")}`;
const RELEASE = `e2e-release-${randomBytes(3).toString("hex")}`;
const AUTHOR = `E2E Author ${randomBytes(3).toString("hex")}`;
const root = path.join(__dirname, "..");

function envValue(name: string): string {
  if (process.env[name]) return process.env[name]!;
  return new RegExp(`^${name}="?([^"\\n]*)"?`, "m").exec(readFileSync(path.join(root, ".env"), "utf8"))?.[1] ?? "";
}
const pool = new pg.Pool({ connectionString: envValue("DATABASE_URL") });
let notice: { value: unknown } | undefined;
let changed: { value: unknown } | undefined;
let scripts: { value: unknown } | undefined;

test.beforeAll(async () => {
  execFileSync("node", ["scripts/create-staff.mjs", "E2E Site Staff", EMAIL], { cwd: root, env: { ...process.env, OPS_STAFF_PASSWORD: PASSWORD, DATABASE_URL: envValue("DATABASE_URL") }, stdio: "pipe" });
  // The spec edits the live notice bar of the dev database, so it puts the original back afterwards.
  notice = (await pool.query("select value from site_setting where key = 'notice'")).rows[0];
  changed = (await pool.query("select value from site_setting where key = 'changed'")).rows[0];
  scripts = (await pool.query("select value from site_setting where key = 'scripts'")).rows[0];
});
test.afterAll(async () => {
  for (const [key, row] of [["notice", notice], ["changed", changed], ["scripts", scripts]] as const) {
    if (row) await pool.query("update site_setting set value = $2 where key = $1", [key, JSON.stringify(row.value)]);
    else await pool.query("delete from site_setting where key = $1", [key]);
  }
  await pool.query("delete from site_post where slug = $1", [SLUG]);
  await pool.query("delete from site_author where name = $1", [AUTHOR]);
  await pool.query("delete from site_release where id = $1", [RELEASE]);
  await pool.query('delete from "user" where email = $1', [EMAIL]);
  await pool.end();
});

test("the content endpoint is closed to anyone without the signature", async ({ request }) => {
  const unsigned = await request.get("/api/site/content");
  expect([401, 404]).toContain(unsigned.status());
  const secret = envValue("SITE_SECRET");
  if (secret) {
    const timestamp = Math.floor(Date.now() / 1000);
    // v2, signed for this route (security F12).
    const headers = { "x-platterly-timestamp": String(timestamp), "x-platterly-signature": `v2=${createHmac("sha256", secret).update(`${timestamp}.GET./api/site/content.`).digest("hex")}`, "x-platterly-event-id": "e2e" };
    const ok = await request.get("/api/site/content", { headers });
    expect(ok.status()).toBe(200);
    expect((await ok.json()).version).toBe(1);
  }
});

test("staff edit the notice bar, add an update and a post with categories, and see the unpublished-changes notice", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();

  await page.getByRole("link", { name: "Website" }).first().click();
  await expect(page.getByRole("heading", { name: "Website" })).toBeVisible();

  await page.getByRole("link", { name: "Notice bar" }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Message").fill("");
  await page.getByLabel("Show the bar").check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("Add a message");
  await page.getByLabel("Message").fill("E2E notice text");
  await page.getByLabel("Link label").fill("Read more");
  await page.getByLabel("Link address").fill("javascript:alert(1)");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("must start with");
  await page.getByLabel("Link address").fill("/catering/");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("p[role=status]")).toContainText("Saved");

  await page.getByRole("link", { name: "What's new" }).click();
  await page.locator("input[name=id]").first().fill(RELEASE);
  await expect(page.locator("input[name=id]").first()).toHaveValue(RELEASE);
  await page.getByLabel("Title").first().fill("E2E update");
  await page.getByLabel("Text").first().fill("Something shipped.");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.locator("p[role=status]")).toContainText("Saved");
  await page.reload();
  await expect(page.getByText("E2E update")).toBeVisible();
  // A second new update at the same address is refused, and the first one stays as it was.
  await page.locator("input[name=id]").first().fill(RELEASE);
  await page.getByLabel("Title").first().fill("Should not replace");
  await page.getByLabel("Text").first().fill("Other text.");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.locator("p[role=alert]")).toContainText(`An update already uses the address ${RELEASE}.`);
  await page.reload();
  await expect(page.getByText("Should not replace")).toHaveCount(0);

  // An author first: a post picks its author from the list.
  await page.getByRole("link", { name: "Blog" }).click();
  await page.getByRole("link", { name: "Add author" }).click();
  await expect(page).toHaveURL(/\/site\/authors\/new$/);
  await page.getByLabel("Name", { exact: true }).fill(AUTHOR);
  await expect(page.getByLabel("Address")).toHaveValue(AUTHOR.toLowerCase().replace(/ /g, "-"));
  await page.getByLabel("Role").fill("Head chef");
  await page.getByLabel("Bio").fill("Cooks for weddings.");
  await page.getByRole("button", { name: "Add author" }).click();
  await expect(page.locator("p[role=status]")).toContainText("Saved");

  await page.getByRole("link", { name: "Blog" }).click();
  await page.getByRole("link", { name: "New post" }).click();
  await page.getByLabel("Address").fill(SLUG);
  await page.getByLabel("Author").selectOption(AUTHOR);
  await page.getByLabel("Title", { exact: true }).fill("E2E post");
  await page.getByLabel("Summary").fill("A short summary.");
  for (const category of ["E2E Cat", "Kitchen"]) {
    await page.getByRole("button", { name: "+ Add new category" }).click();
    await page.getByLabel("New category name").fill(category);
    await page.getByRole("button", { name: "Add", exact: true }).click();
  }
  await page.getByRole("textbox", { name: "Post text" }).click();
  await page.keyboard.type("Body text.");
  await page.getByRole("button", { name: "Add post" }).click();
  await expect(page.locator("p[role=status]")).toContainText("Saved");
  await page.goto("/site/posts");
  await expect(page.getByRole("link", { name: "E2E post" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Rename E2E Cat" })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: AUTHOR })).toContainText("1 post");

  await page.getByRole("link", { name: "Legal pages" }).click();
  await expect(page.getByRole("link", { name: "Terms of service" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Security" })).toBeVisible();

  await page.getByRole("link", { name: "Publish", exact: true }).click();
  await expect(page.getByText("Unpublished changes")).toBeVisible();
  const configured = !!envValue("SITE_SECRET") && !!envValue("SITE_DEPLOY_HOOK_URL");
  if (!configured) {
    await expect(page.getByText("Publishing is not set up on this server yet")).toBeVisible();
    await expect(page.getByRole("button", { name: "Publish to the site" })).toBeDisabled();
  }
});

test("staff add scripts as separate boxes, are refused bad code, switch one off from the list and delete one", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await page.goto("/site/scripts");

  const add = page.locator("form").filter({ has: page.getByRole("button", { name: "Add script" }) });
  await add.getByLabel("Name").fill("E2E Analytics");
  await add.getByLabel("Code").fill("<div>not a script</div>");
  await add.getByRole("button", { name: "Add script" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("exactly as the tool gives it");

  await add.getByLabel("Code").fill("<script>window.e2e=1</script>");
  await add.getByLabel("Cookies it sets").fill("_e2e, bad name!");
  await add.getByRole("button", { name: "Add script" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("Cookie names");

  await add.getByLabel("Cookies it sets").fill("_e2e");
  await add.getByLabel("Kind").selectOption("marketing");
  await add.getByLabel("Where on the page").selectOption("footer");
  await add.getByLabel("Turn this script on").check();
  await add.getByRole("button", { name: "Add script" }).click();
  await expect(page.locator("p[role=status]")).toContainText("Saved");
  await page.reload();

  const box = page.getByTestId("script-e2e-analytics");
  await expect(box).toContainText("Marketing");
  await expect(box).toContainText("Footer");
  const sw = box.getByRole("switch");
  await expect(sw).toHaveAttribute("aria-checked", "true");
  // The list sits beside the Add form on a wide screen.
  const addBox = await add.boundingBox();
  const listBox = await box.boundingBox();
  expect(listBox!.x).toBeGreaterThan(addBox!.x + addBox!.width - 1);

  // The switch changes the script without opening the accordion.
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expect(box).not.toHaveAttribute("open", "");
  await page.reload();
  await expect(page.getByTestId("script-e2e-analytics").getByRole("switch")).toHaveAttribute("aria-checked", "false");

  // Editing the rest keeps the switch where it was; the edit form has no second on/off control.
  await box.locator("summary").click();
  await expect(box.getByLabel("Turn this script on")).toHaveCount(0);
  await box.getByLabel("What it does").fill("measures advert clicks");
  await box.getByRole("button", { name: "Save", exact: true }).click();
  await expect(box.locator("p[role=status]")).toContainText("Saved");
  await page.reload();
  await expect(page.getByTestId("script-e2e-analytics").getByRole("switch")).toHaveAttribute("aria-checked", "false");

  await page.getByTestId("script-e2e-analytics").locator("summary").click();
  await page.getByRole("button", { name: "Delete this script" }).click();
  await expect(page.getByText("E2E Analytics")).toHaveCount(0);
});
