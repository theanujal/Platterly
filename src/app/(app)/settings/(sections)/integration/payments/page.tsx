import type { Metadata } from "next";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { originFor } from "@/lib/routing/hosts";
import { countryOf } from "@platterly/contract";
import { taxNamesFor } from "@platterly/contract/tax";
import { prisma } from "@/lib/db";
import { getPaymentSettingsView } from "@/modules/payments/payment-settings";
import { getTaxSettings } from "@/modules/payments/tax-settings";
import { SettingsCard } from "../../../_components/settings-ui";
import { PaymentsSettings } from "./_components/payments-settings";

export const metadata: Metadata = {
  title: "Payments — Caterly",
  robots: { index: false, follow: false },
};

export default async function PaymentsSettingsPage() {
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ settings: ["view"] }, organizationId);
  const [settings, tax, org] = await Promise.all([
    getPaymentSettingsView(organizationId),
    getTaxSettings(organizationId),
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { countryCode: true, state: true } }),
  ]);
  const country = countryOf(org.countryCode);
  const webhookUrl = `${originFor("catering")}/api/webhooks/razorpay/${organizationId}`;

  return (
    <SettingsCard title="Payments" description="How your customers pay you. Money goes straight to your own account; Platterly never holds it.">
      <PaymentsSettings
        settings={settings}
        webhookUrl={webhookUrl}
        tax={tax && { ...tax, ...taxNamesFor(country.code, org.state), title: country.tax.name, idLabel: country.tax.idLabel, maxLines: country.tax.maxLines }}
      />
    </SettingsCard>
  );
}
