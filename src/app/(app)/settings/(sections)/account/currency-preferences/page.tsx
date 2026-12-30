import type { Metadata } from "next";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { EditablePanel } from "../../../_components/editable-panel";
import { Detail, DetailGrid, InfoBox, SettingsCard, SettingsPanel } from "../../../_components/settings-ui";
import { COUNTRIES_BY_CODE, COUNTRY_CODES, countryOf } from "@platterly/contract/country";
import { COUNTRY_LOCK_REASON, countryLock } from "@/modules/tenants/country-change";
import { CountryForm } from "./_components/country-form";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { timeZoneOptions } from "@/lib/time/time-zone-options";
import { prisma } from "@/lib/db";
import { currencyOf, currencySymbol } from "@platterly/contract/money";
import { getCurrencyPreferencesAction } from "./actions";
import { TimeZoneForm } from "./_components/time-zone-form";
import { CurrencyPreferencesForm } from "./_components/currency-preferences-form";
import { MeasurementForm } from "./_components/measurement-form";
import { getKitchenUnits } from "@/lib/units/kitchen-units";
import { MEASUREMENT_OPTIONS, ROUNDING_OPTIONS } from "./types";

export const metadata: Metadata = {
  title: "Currency & Time Zone — Caterly",
  robots: { index: false, follow: false },
};

export default async function CurrencyPreferencesPage() {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ settings: ["view"] }, organizationId);
  const preferences = await getCurrencyPreferencesAction();
  const timeZone = await getTenantTimeZone(organizationId);
  const { countryCode, currency: storedCurrency } = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { countryCode: true, currency: true } });
  const currency = currencyOf(storedCurrency);
  const units = await getKitchenUnits(organizationId);
  const zoneOptions = timeZoneOptions(countryCode, timeZone);
  const [lock, owner] = await Promise.all([countryLock(organizationId), prisma.member.findFirst({ where: { organizationId, userId: session.user.id, role: "owner", disabledAt: null }, select: { id: true } })]);
  const country = countryOf(countryCode);
  const countryView = (
    <>
      <DetailGrid>
        <Detail label="Country" value={country.name} />
      </DetailGrid>
      {lock && <p className="text-sm text-muted-foreground">{COUNTRY_LOCK_REASON[lock]}</p>}
    </>
  );

  return (
    <SettingsCard title="Currency & Time Zone" description="How amounts are displayed, and when a day starts for your business.">
      {owner && !lock ? (
        <EditablePanel
          editLabel="Edit Country"
          heading={<h2 className="text-sm font-semibold">Country</h2>}
          view={countryView}
          edit={<CountryForm initialValue={country.code} options={COUNTRY_CODES.map((code) => ({ value: code, label: COUNTRIES_BY_CODE[code].name }))} />}
        />
      ) : (
        <SettingsPanel>
          <h2 className="text-sm font-semibold">Country</h2>
          {countryView}
        </SettingsPanel>
      )}
      <EditablePanel
        editLabel="Edit Preferences"
        heading={<h2 className="text-sm font-semibold">Display Format</h2>}
        view={
          <>
            <DetailGrid>
              <Detail label="Currency" value={`${currency} (${currencySymbol(currency)})`} />
              <Detail label="Decimal Places" value={String(preferences.decimalPlaces)} />
              <Detail label="Rounding" value={ROUNDING_OPTIONS.find((o) => o.value === preferences.roundingMode)?.label} />
            </DetailGrid>
            <InfoBox tone="neutral">
              <p>Display and formatting only — this doesn&apos;t change any calculations. India GST remains the only tax engine.</p>
            </InfoBox>
          </>
        }
        edit={<CurrencyPreferencesForm initialValues={preferences} />}
      />
      <EditablePanel
        editLabel="Edit Time Zone"
        heading={<h2 className="text-sm font-semibold">Time Zone</h2>}
        view={
          <>
            <DetailGrid>
              <Detail label="Time Zone" value={zoneOptions.find((o) => o.value === timeZone)?.label} />
            </DetailGrid>
            <InfoBox tone="neutral">
              <p>Decides Today / Tomorrow on orders, overdue payments and the calendar. Every business starts on India time.</p>
            </InfoBox>
          </>
        }
        edit={<TimeZoneForm initialValue={timeZone} options={zoneOptions} />}
      />
      {units.countryCode === "IN" ? null : (
        <EditablePanel
          editLabel="Edit Units"
          heading={<h2 className="text-sm font-semibold">Measurement System</h2>}
          view={
            <>
              <DetailGrid>
                <Detail label="Units" value={MEASUREMENT_OPTIONS.find((o) => o.value === units.measurementSystem)?.label} />
              </DetailGrid>
              <InfoBox tone="neutral">
                <p>Changes which units are listed first. Items you already have keep their unit.</p>
              </InfoBox>
            </>
          }
          edit={<MeasurementForm initialValue={units.measurementSystem} />}
        />
      )}
    </SettingsCard>
  );
}
