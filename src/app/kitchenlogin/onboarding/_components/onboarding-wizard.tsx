"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { completeOnboardingAction, skipOnboardingAction } from "../../actions";
import { OnboardingLayout } from "./onboarding-layout";
import { OnboardingStepHeader } from "./onboarding-step-header";
import { OnboardingBottomNav } from "./onboarding-bottom-nav";
import { BusinessBasicsStep } from "./steps/business-basics-step";
import { ContactAddressStep } from "./steps/contact-address-step";
import { BusinessSetupStep } from "./steps/business-setup-step";
import { OnlinePresenceStep } from "./steps/online-presence-step";
import { BrandIdentityStep } from "./steps/brand-identity-step";
import { isValidPhone } from "@/lib/phone";
import { checkAddressAbroad, COUNTRIES_BY_CODE } from "@platterly/contract/country";
import { useCountry } from "@/lib/country/use-country";
import { EMPTY_WIZARD_STATE, STEP_LABELS, type WizardState, type StageStatus } from "./types";

const MAX_LOGO_BYTES = 4 * 1024 * 1024;

const STEP_CONTENT = [
  { heading: "Tell us about your business", supportingText: "This appears across Platterly and, eventually, your public storefront." },
  { heading: "Where can customers reach you?", supportingText: "Used for invoices and customer communication." },
  { heading: "GST and order numbers", supportingText: "GST is optional — add it now, or later in Settings. Order numbers can be changed later too." },
  { heading: "Your online presence", supportingText: "Optional links customers can find you on." },
  { heading: "Add your logo", supportingText: "Shown on invoices and your public menu." },
] as const;

interface OnboardingWizardProps {
  accountHolderFirstName: string;
  accountHolderLastName: string;
  /** The phone given at sign-up; pre-fills the business mobile number on step 2. */
  signUpPhone: string;
  /** GST is for kitchens in India; elsewhere the tax rates are in Settings -> Payments. */
  showGst: boolean;
}

// Chunk 4 Group 4.3 — five-step wizard, PRD Updated-doc §3. Redesigned
// (AJ, 2026-09-14) into a split-screen shell with a persistent left stage
// list and a dedicated completion route — see OnboardingLayout and
// onboarding/complete/page.tsx. Reached only via the sign-up form's
// post-success redirect (never re-shown after that — see
// src/app/kitchenlogin/page.tsx). The Organization already exists by the
// time this renders (provisioned at signup), so "Skip for now" needs no
// server call, and the final submit is an update, not a create.
export function OnboardingWizard({ accountHolderFirstName, accountHolderLastName, signUpPhone, showGst }: OnboardingWizardProps) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const country = COUNTRIES_BY_CODE[useCountry()];
  // A kitchen abroad starts with its country filled in; India's step starts blank, as today.
  const [values, setValues] = useState<WizardState>({ ...EMPTY_WIZARD_STATE, contactPhone: signUpPhone, country: country.code === "IN" ? "" : country.name });
  const [logo, setLogo] = useState<File | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function setField<K extends keyof WizardState>(key: K, value: WizardState[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  function handleLogoSelect(file: File | null) {
    if (file && file.size > MAX_LOGO_BYTES) {
      setLogoError("Logo must be 4MB or smaller.");
      setLogo(null);
      return;
    }
    if (file && file.type !== "image/png" && file.type !== "image/jpeg" && file.type !== "image/webp") {
      setLogoError("Logo must be a PNG, JPG or WebP image.");
      setLogo(null);
      return;
    }
    setLogoError(null);
    setLogo(file);
  }

  function canAdvanceFromStep1() {
    return values.businessName.trim().length > 0;
  }

  // AJ's explicit ask (2026-09-16): every Contact & Address field is now mandatory.
  function canAdvanceFromStep2() {
    return (
      values.addressLine1.trim().length > 0 &&
      values.city.trim().length > 0 &&
      (values.state.trim().length > 0 || (country.code !== "IN" && !country.regions.required)) &&
      values.postalCode.trim().length > 0 &&
      checkAddressAbroad(country.code, { region: values.state, postcode: values.postalCode }) === null &&
      values.country.trim().length > 0 &&
      isValidPhone(values.contactPhone)
    );
  }

  // The order number preview and the server both need these to make sense.
  function canAdvanceFromStep3() {
    const next = Number(values.orderNumberNextValue);
    const digits = Number(values.orderNumberPadding);
    return Number.isInteger(next) && next >= 1 && Number.isInteger(digits) && digits >= 1 && digits <= 10;
  }

  function buildFormData() {
    const formData = new FormData();
    formData.set("businessName", values.businessName);
    formData.set("businessDescription", values.businessDescription);
    formData.set("addressLine1", values.addressLine1);
    formData.set("city", values.city);
    formData.set("state", values.state);
    formData.set("postalCode", values.postalCode);
    formData.set("country", values.country);
    formData.set("mobileNumber", values.contactPhone);
    formData.set("gstNumber", values.gstNumber);
    formData.set("gstShowOnInvoices", String(values.gstShowOnInvoices));
    formData.set("gstRate", values.gstRate);
    formData.set("gstType", values.gstType);
    formData.set("orderNumberPrefix", values.orderNumberPrefix);
    formData.set("orderNumberNextValue", values.orderNumberNextValue);
    formData.set("orderNumberPadding", values.orderNumberPadding);
    formData.set("websiteUrl", values.websiteUrl);
    formData.set("instagramUrl", values.instagramUrl);
    formData.set("facebookUrl", values.facebookUrl);
    formData.set("linkedinUrl", values.linkedinUrl);
    if (logo) {
      formData.set("logo", logo);
    }
    return formData;
  }

  async function handleSkip() {
    setError(null);
    setPending(true);
    const result = await skipOnboardingAction(buildFormData());
    if (!result.ok) {
      setPending(false);
      setError(result.error);
      return;
    }
    // replace, not push: Back from the Dashboard must not return to the wizard.
    router.replace("/dashboard");
  }

  async function handleFinish() {
    setError(null);
    setPending(true);

    const formData = buildFormData();
    const result = await completeOnboardingAction(formData);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.replace("/kitchenlogin/onboarding/complete");
  }

  function handleContinue() {
    if (step < STEP_LABELS.length) {
      setStep(step + 1);
    } else {
      void handleFinish();
    }
  }

  const stages: { label: string; status: StageStatus }[] = STEP_LABELS.map((label, index) => ({
    label,
    status: index + 1 < step ? "completed" : index + 1 === step ? "active" : "pending",
  }));

  const content = step === 3 && !showGst ? { heading: "Order numbers", supportingText: "You can change these later in Settings." } : STEP_CONTENT[step - 1];

  return (
    <OnboardingLayout steps={stages}>
      <OnboardingStepHeader
        stepIndicator={`Step ${step} of ${STEP_LABELS.length}`}
        heading={content.heading}
        supportingText={content.supportingText}
      />

      {step === 1 && (
        <BusinessBasicsStep
          accountHolderFirstName={accountHolderFirstName}
          accountHolderLastName={accountHolderLastName}
          values={values}
          setField={setField}
        />
      )}
      {step === 2 && <ContactAddressStep values={values} setField={setField} />}
      {step === 3 && <BusinessSetupStep showGst={showGst} values={values} setField={setField} />}
      {step === 4 && <OnlinePresenceStep values={values} setField={setField} />}
      {step === 5 && <BrandIdentityStep onLogoSelect={handleLogoSelect} logoError={logoError} />}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <OnboardingBottomNav
        showBack={step > 1}
        onBack={() => setStep(step - 1)}
        onSkip={() => void handleSkip()}
        onContinue={handleContinue}
        continueLabel={step < STEP_LABELS.length ? "Continue" : "Complete Setup"}
        continueDisabled={(step === 1 && !canAdvanceFromStep1()) || (step === 2 && !canAdvanceFromStep2()) || (step === 3 && !canAdvanceFromStep3())}
        pending={pending}
      />
    </OnboardingLayout>
  );
}
