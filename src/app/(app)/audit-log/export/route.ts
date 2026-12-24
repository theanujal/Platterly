import { requireActiveOrganization, requirePermission, canSee } from "@/lib/auth/require-session";
import { prisma } from "@/lib/db";
import { exportResponse, parseFormat } from "@/lib/export/tabular";
import { AUDIT_EXPORT_LIMIT, exportAuditLog, withoutMoneyFigures } from "@/modules/audit/audit-log";
import { parseIsoDate } from "@/modules/expenses/date-range";
import { aboutSheet, auditSheets } from "@/modules/reports/export-sheets";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { getKitchenMoney } from "@/lib/money/kitchen-money";
import { formatFor } from "@/lib/money/format";

/** Chunk 24 — the Audit Log with the page's filters (search, record, person, dates) as CSV or Excel, newest first, at most 10,000 rows. */
export async function GET(request: Request) {
  const { organizationId } = await requireActiveOrganization();
  const timeZone = await getTenantTimeZone(organizationId);
  await requirePermission({ audit: ["view"] }, organizationId);
  await requirePermission({ reports: ["export"] }, organizationId);
  const q = new URL(request.url).searchParams;
  const from = parseIsoDate(q.get("from") ?? undefined);
  const to = parseIsoDate(q.get("to") ?? undefined);
  const showMoney = await canSee("financialReports", organizationId);
  const [organization, loaded] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true } }),
    exportAuditLog(organizationId, { search: q.get("q") ?? undefined, recordType: q.get("type") ?? undefined, actorId: q.get("who") ?? undefined, from, to }),
  ]);
  const entries = showMoney ? loaded : withoutMoneyFigures(loaded);
  const { number } = formatFor(await getKitchenMoney(organizationId));
  const note = entries.length >= AUDIT_EXPORT_LIMIT ? `Only the newest ${number(AUDIT_EXPORT_LIMIT)} entries are included. Narrow the dates for the rest.` : undefined;
  const about = aboutSheet({ timeZone, report: "Audit log", kitchen: organization.name, from, to, note });
  return exportResponse(parseFormat(q.get("format")), `${organization.name} audit log`, [about, ...auditSheets(entries, timeZone)]);
}
