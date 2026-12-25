import "server-only";
import { parseAllergenSet, type AllergenSet } from "@platterly/contract/allergens";
import { prisma } from "@/lib/db";
import { allergensOn } from "@/modules/allergens/settings";
import { buildLibraryIndex, findLibraryMatch } from "./match";

/**
 * The library's suggested allergens for these stock item names (W6b), by name. Only the same name or another name of the entry counts, never
 * one that is merely close. Brackets are dropped when names are compared, so a name with its own bracket ("Butter (Peanut)") must match as it is written.
 */
export async function suggestAllergens(organizationId: string, names: string[]): Promise<Map<string, AllergenSet>> {
  const out = new Map<string, AllergenSet>();
  if (names.length === 0 || !(await allergensOn(organizationId))) return out;
  const rows = await prisma.systemIngredient.findMany({ where: { isActive: true }, select: { id: true, name: true, aliases: true, allergens: true } });
  const index = buildLibraryIndex(rows);
  const written = new Map(rows.flatMap((r) => [r.name, ...r.aliases].map((n) => [n.trim().toLowerCase(), r.id])));
  const byId = new Map(rows.map((r) => [r.id, parseAllergenSet(r.allergens)]));
  for (const name of new Set(names)) {
    const match = /[([]/.test(name) ? null : findLibraryMatch(name, index);
    const set = byId.get(written.get(name.trim().toLowerCase()) ?? (match?.kind === "exact" ? match.entry.id : ""));
    if (set && set.contains.length + set.mayContain.length > 0) out.set(name, set);
  }
  return out;
}
