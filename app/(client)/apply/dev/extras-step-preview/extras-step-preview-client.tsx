"use client";

import { useState, type FC } from "react";
import { ApplyTwoColumn } from "@/components/apply/apply-two-column";
import { ExtrasBreakdown } from "@/components/apply/extras-breakdown";
import { ExtrasStepPanel } from "@/components/apply/extras-step-panel";
import { MobilePaymentStepLine } from "@/components/apply/mobile-payment-step-line";
import { PayOrderSummary } from "@/components/apply/pay-order-summary";
import { PaymentDisplayCurrencyProvider } from "@/components/apply/payment-display-currency";
import { PaymentProviderChoice, type TExpressCheckoutMode } from "@/components/apply/payment-provider-choice";
import type { TPublicPaymentChoice } from "@/lib/applications/public-application";
import type { TClientQuotePreview } from "@/lib/apply/checkout-extras-ui";

interface IExtrasStepPreviewClientProps {
  view: "extras" | "pay";
  selected: boolean;
}

const travellers = 2;

const previewFor = (selected: boolean): TClientQuotePreview => {
  const insuranceUnit = 7900;
  const visa = 81400 * travellers;
  const fast = 36800 * travellers;
  const insurance = selected ? insuranceUnit * travellers : 0;
  return {
    currency: "AED",
    todayUae: "2026-11-25",
    maxTravelDate: "2027-05-24",
    travelDateRequired: false,
    thresholdDays: 4,
    travelDate: "2026-11-25",
    daysUntilTravel: 0,
    recommendFastTrack: false,
    processingSpeed: "fast_track",
    processingSpeedSource: "customer",
    locked: false,
    travellerCount: travellers,
    visaLines: [
      { applicationId: "app-a", serviceId: "svc", amountMinor: "81400" },
      { applicationId: "app-b", serviceId: "svc", amountMinor: "81400" },
    ],
    extraLines: [
      { key: "fast_track", applicationId: "app-a", amountMinor: "36800" },
      { key: "fast_track", applicationId: "app-b", amountMinor: "36800" },
      ...(selected
        ? [
            { key: "travel_insurance" as const, applicationId: "app-a", amountMinor: "7900" },
            { key: "travel_insurance" as const, applicationId: "app-b", amountMinor: "7900" },
          ]
        : []),
    ],
    availableExtras: [
      {
        key: "travel_insurance",
        unitAmountMinor: "7900",
        travellerCount: travellers,
        sumAmountMinor: String(insuranceUnit * travellers),
        selected,
        chargeBasis: "per_traveller",
        labelI18n: { en: "Travel insurance" },
        descriptionI18n: { en: "Medical cover for the trip.", ar: "تغطية طبية للرحلة." },
        promiseI18n: null,
        termsUrl: null,
      },
      {
        key: "fast_track",
        unitAmountMinor: "36800",
        travellerCount: travellers,
        sumAmountMinor: String(fast),
        selected: true,
        chargeBasis: "per_traveller",
        labelI18n: { en: "Fast Track" },
        descriptionI18n: {},
        promiseI18n: { en: "within 24 hours", ar: "خلال 24 ساعة" },
        termsUrl: null,
      },
    ],
    visaAmountMinor: String(visa),
    extrasAmountMinor: String(fast + insurance),
    totalAmountMinor: String(visa + fast + insurance),
  };
};

const visaNames = ["30-day tourist visa", "30-day tourist visa"];

const paymentChoices = (totalMinor: string): TPublicPaymentChoice[] => [
  {
    provider: "stripe",
    isDefault: true,
    defaultCurrency: "AED",
    currencies: [{ code: "AED", amountMinor: totalMinor }],
  },
  {
    provider: "ziina",
    isDefault: false,
    defaultCurrency: "AED",
    currencies: [{ code: "AED", amountMinor: totalMinor }],
  },
];

/** Stand-in for Stripe's own Express Checkout Link button. The live button is drawn by Stripe and is not styled here. */
const PreviewLinkButton: FC = () => (
  <button
    type="button"
    className="flex h-11 w-full items-center justify-center rounded-[6px] bg-[#00D66F] text-[15px] font-semibold text-[#011E0F]"
  >
    Pay securely with Link
  </button>
);

interface IPreviewWalletButtonProps {
  label: string;
  className: string;
}

const PreviewWalletButton: FC<IPreviewWalletButtonProps> = ({ label, className }) => (
  <button type="button" className={className} aria-label={label}>
    {label}
  </button>
);

const PreviewCardForm: FC = () => (
  <div className="space-y-3" data-testid="preview-card-form">
    <label className="block space-y-1 text-sm">
      <span>Card number</span>
      <input
        readOnly
        tabIndex={-1}
        className="border-border h-11 w-full rounded-[8px] border px-3"
        placeholder="Card number"
        autoComplete="off"
      />
    </label>
    <div className="grid grid-cols-2 gap-3">
      <label className="block space-y-1 text-sm">
        <span>Expiry</span>
        <input readOnly tabIndex={-1} className="border-border h-11 w-full rounded-[8px] border px-3" placeholder="MM / YY" autoComplete="off" />
      </label>
      <label className="block space-y-1 text-sm">
        <span>CVC</span>
        <input readOnly tabIndex={-1} className="border-border h-11 w-full rounded-[8px] border px-3" placeholder="CVC" autoComplete="off" />
      </label>
    </div>
  </div>
);

export const ExtrasStepPreviewClient: FC<IExtrasStepPreviewClientProps> = ({ view, selected }) => {
  const preview = previewFor(selected);
  const [expressMode, setExpressMode] = useState<TExpressCheckoutMode>("link");
  const expressCheckout =
    expressMode === "apple_pay" ? (
      <PreviewWalletButton label="Apple Pay" className="flex h-11 w-full items-center justify-center rounded-[6px] bg-black text-[15px] font-semibold text-white" />
    ) : expressMode === "google_pay" ? (
      <PreviewWalletButton label="Google Pay" className="border-border flex h-11 w-full items-center justify-center rounded-[6px] border bg-white text-[15px] font-semibold text-[#3c4043]" />
    ) : (
      <PreviewLinkButton />
    );
  return (
    <ApplyTwoColumn
      currentStep={view === "pay" ? 5 : 4}
      phase={view === "pay" ? undefined : "extras"}
      includeExtras
      summaryFrom={view === "pay" ? "always" : "desktop"}
      contentFirstOnMobile={view === "pay"}
      applicationId="extras-fixture"
      tripHref="/apply/start?nationality=IN&application=extras-fixture&extras=1"
      hasSelectedVisa
      visaSummary={
        <div className="border-border bg-card rounded-[12px] border p-4 shadow-[0_4px_20px_rgba(0,0,0,0.06)] sm:p-5">
          <ExtrasBreakdown
            preview={preview}
            visaNames={visaNames}
            updating={false}
            showSpeed={view !== "pay"}
            hideTotalOnMobile={view === "pay"}
            announcement={null}
          />
        </div>
      }
      contentClassName="mx-auto w-full max-w-4xl space-y-8"
    >
      {view === "pay" ? (
        <PaymentDisplayCurrencyProvider>
          <PayOrderSummary applicationId="extras-fixture" visaNames={visaNames} previewOverride={preview} showLineItems={false} />
          <MobilePaymentStepLine step={5} total={6} />
          <div id="draft-payment-section">
          <PaymentProviderChoice
            choices={paymentChoices(preview.totalAmountMinor)}
            catalogCurrency="AED"
            termsAccepted={false}
            onTermsAcceptedChange={() => undefined}
            termsError={null}
            onTermsError={() => undefined}
            wallets={{ applePay: true, googlePay: true }}
            expressCheckout={expressCheckout}
            onExpressModeChange={setExpressMode}
            stripeForm={<PreviewCardForm />}
            stripeCheckout="ready"
            onPlaceOrder={() => undefined}
            onBack={() => undefined}
          />
          </div>
        </PaymentDisplayCurrencyProvider>
      ) : (
        <ExtrasStepPanel
          preview={preview}
          visaNames={visaNames}
          loading={false}
          updating={false}
          updateError={null}
          priceChanged={false}
          locked={false}
          announcement={null}
          backHref="/apply/dev/extras-step-preview"
          onInsurance={() => undefined}
          onContinue={() => undefined}
          onSkip={() => undefined}
          onRetry={() => undefined}
          onCancelCheckout={() => undefined}
        />
      )}
    </ApplyTwoColumn>
  );
};
