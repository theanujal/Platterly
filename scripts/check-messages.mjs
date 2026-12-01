// `npm run check:messages`: checks packages/messages/*.json with checkCatalogs. Errors fail (exit 1); missing translations are only listed.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { checkCatalogs } from "../packages/messages/check.mjs";

const dir = path.join(import.meta.dirname, "..", "packages", "messages");
const catalogs = {};
const errors = [];
for (const file of readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "package.json")) {
  try {
    catalogs[file.replace(/\.json$/, "")] = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
  } catch (error) {
    errors.push(`${file}: not valid JSON (${error.message})`);
  }
}
const result = checkCatalogs(catalogs);
errors.push(...result.errors);
for (const [locale, keys] of Object.entries(result.missing)) console.log(`${locale}.json: ${keys.length} translation(s) missing (English shows instead)`);
for (const error of errors) console.error(`✗ ${error}`);
console.log(errors.length ? `Message check failed: ${errors.length} problem(s).` : `Message check passed (${Object.keys(catalogs).join(", ")}).`);
process.exit(errors.length ? 1 : 0);
