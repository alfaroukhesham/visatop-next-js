/** @vitest-environment jsdom */

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicApplication, TPublicPaymentChoice } from "@/lib/applications/public-application";
import type { TClientQuotePreview } from "@/lib/apply/checkout-extras-ui";

const quote: TClientQuotePreview = {
  currency: "NGN",
  todayUae: "2026-12-18",
  maxTravelDate: "2027-06-18",
  travelDateRequired: false,
  thresholdDays: 4,
  travelDate: "2026-12-28",
  daysUntilTravel: 10,
  recommendFastTrack: true,
  processingSpeed: "fast_track",
  processingSpeedSource: "customer",
  locked: false,
  travellerCount: 1,
  visaLines: [{ applicationId: "app-ng", serviceId: "svc-1", amountMinor: "33245000" }],
  extraLines: [{ key: "fast_track", applicationId: "app-ng", amountMinor: "13801500" }],
  availableExtras: [
    {
      key: "fast_track",
      unitAmountMinor: "13801500",
      travellerCount: 1,
      sumAmountMinor: "13801500",
      selected: true,
      chargeBasis: "per_traveller",
      labelI18n: {},
      descriptionI18n: {},
      promiseI18n: null,
      termsUrl: null,
      prices: [
        { currency: "NGN", amountMinor: "13801500" },
        { currency: "USD", amountMinor: "10000" },
        { currency: "AED", amountMinor: "36700" },
      ],
    },
  ],
  visaAmountMinor: "33245000",
  extrasAmountMinor: "13801500",
  totalAmountMinor: "47046500",
};

const choices: TPublicPaymentChoice[] = [
  {
    provider: "stripe",
    isDefault: true,
    defaultCurrency: "NGN",
    currencies: [{ code: "NGN", amountMinor: "47046500" }],
  },
  {
    provider: "ziina",
    isDefault: false,
    defaultCurrency: "USD",
    currencies: [
      { code: "USD", amountMinor: "35000" },
      { code: "AED", amountMinor: "128600" },
    ],
  },
];

const activeQuote = vi.hoisted(() => ({ preview: null as TClientQuotePreview | null }));

const catalog = vi.hoisted(() => ({
  mode: "pending" as "pending" | "fail" | "card",
  release: () => undefined as void,
}));

vi.mock("@/components/client/customer-i18n-provider", () => ({
  useCustomerT: () => (key: string, vars?: Record<string, string | number>) => {
    const copy: Record<string, string> = {
      "payment.orderTitle": "Your order",
      "payment.tripDetailsTitle": "Trip details",
      "payment.total": "Total",
      "payment.detailsTitle": "Payment details",
      "payment.expressCheckout": "Express checkout",
      "payment.expressOr": "OR",
      "payment.linkExpress": "Link",
      "payment.choiceIntro": "You have two ways to pay.",
      "payment.recommended": "Recommended",
      "payment.stripeOption": "Card, Apple Pay, and Google Pay",
      "payment.stripeMethods": "Card, Apple Pay, Google Pay, and Link",
      "payment.ziinaOption": "Ziina",
      "payment.ziinaMethods": "Ziina secure checkout",
      "payment.currenciesLabel": "Currencies",
      "payment.payInCurrency": "Pay in {currency}",
      "payment.totalAtCheckout": "Total at checkout",
      "payment.catalogUnavailable": "Visa details couldn't be loaded.",
      "payment.nameLabel": "Name",
      "payment.emailLabel": "Email",
      "payment.dateOfBirthLabel": "Date of birth",
      "payment.passportLabel": "Passport",
      "payment.notAddedYet": "Not added yet",
      "payment.quantityOne": "× 1",
      "payment.placeOrder": "Place order",
      "payment.back": "Back",
      "payment.secureCardLine": "Pay securely",
      "payment.stripeFormPending": "Stripe opens here",
      "payment.ziinaFormPending": "Ziina opens here",
      "extras.recap.total": "Total",
      "extras.arrivalLabel": "Arrival in the UAE",
      "extras.notSet": "Not set",
      "extras.recap.fastTrack": "Fast Track processing",
      "extras.recap.updating": "Updating total",
      "speed.readonly.fast": "Processing: Fast Track (within 24 hours)",
      "payment.badges.allFeesIncluded": "All fees included",
      "payment.badges.noHiddenCharges": "No hidden charges",
    };
    const text = copy[key] ?? key;
    if (!vars) return text;
    return Object.entries(vars).reduce((next, [name, value]) => next.replaceAll(`{${name}}`, String(value)), text);
  },
  useCustomerLocale: () => "en",
}));

vi.mock("@/components/apply/checkout-quote-provider", () => ({
  useCheckoutQuoteOptional: () => ({
    preview: activeQuote.preview,
    loading: false,
    updating: false,
    loadError: null,
    announcement: null,
    locked: false,
    paying: false,
  }),
}));

vi.mock("@/lib/stores/client-auth-store", () => ({
  useClientAuthStore: (selector: (state: { session: null }) => unknown) => selector({ session: null }),
}));

vi.mock("@/lib/analytics/checkout-recap-total", () => ({ rememberCheckoutRecapTotal: () => undefined }));
vi.mock("@/lib/analytics/gtag-client", () => ({ trackEventOnce: () => undefined }));
vi.mock("@/lib/analytics/meta-pixel-advanced-matching", () => ({ setMetaAdvancedMatchingPhone: () => undefined }));
vi.mock("@/lib/payments/local-checkout-config", () => ({
  formatLocalCheckoutCurrencyName: (code: string) => code,
}));

vi.mock("@/lib/portal/fetch-envelope", () => ({
  fetchApiEnvelope: vi.fn((url: string) => {
    const href = String(url);
    if (href.includes("/catalog/services")) {
      if (catalog.mode === "fail") return Promise.resolve({ ok: false, error: { message: "unavailable" } });
      if (catalog.mode === "card") {
        return Promise.resolve({
          ok: true,
          data: {
            services: [
              {
                id: "svc-1",
                name: "30 Days - Single Entry",
                durationDays: 30,
                entries: "single",
                displayPriceMinor: "25000",
                currency: "USD",
              },
            ],
          },
        });
      }
      return new Promise((resolve) => {
        catalog.release = () =>
          resolve({
            ok: true,
            data: {
              services: [
                {
                  id: "svc-1",
                  name: "30 Days - Single Entry",
                  durationDays: 30,
                  entries: "single",
                  displayPriceMinor: "25000",
                  currency: "USD",
                },
              ],
            },
          });
      });
    }
    if (href.includes("/catalog/apply-config")) {
      return Promise.resolve({
        ok: true,
        data: { badges: { allFeesIncluded: "All fees included", noHiddenCharges: "No hidden charges" } },
      });
    }
    if (href.includes("/applications/")) {
      return Promise.resolve({
        ok: true,
        data: { application: { applicant: { fullName: "Ada Lovelace", phone: null } } },
      });
    }
    return Promise.resolve({ ok: false, error: { message: "missing" } });
  }),
}));

import { CheckoutOrderRecap } from "@/components/apply/checkout-order-recap";
import { PayOrderSummary } from "@/components/apply/pay-order-summary";
import { PaymentDisplayCurrencyProvider } from "@/components/apply/payment-display-currency";
import { PaymentProviderChoice } from "@/components/apply/payment-provider-choice";

const application = {
  id: "app-ng",
  nationalityCode: "NG",
  serviceId: "svc-1",
  catalogCurrency: "NGN",
  checkoutOffer: { provider: "stripe", currency: "NGN" },
  guestEmail: "ada@example.com",
  isGuest: true,
  applicant: {
    fullName: "Ada Lovelace",
    dateOfBirth: null,
    passportNumber: null,
    phone: null,
    placeOfBirth: null,
    nationality: null,
    passportExpiryDate: null,
    profession: null,
    address: null,
  },
} as PublicApplication;

activeQuote.preview = quote;

const renderTotals = () =>
  render(
    <PaymentDisplayCurrencyProvider>
      <PayOrderSummary
        applicationId="app-ng"
        visaNames={["30 Days - Single Entry"]}
        previewOverride={quote}
        showLineItems={false}
      />
      <CheckoutOrderRecap application={application} hideTotalOnMobile showProcessingSpeed={false} showTitle={false} />
      <PaymentProviderChoice
        choices={choices}
        termsAccepted
        onTermsAcceptedChange={() => undefined}
        termsError={null}
        onTermsError={() => undefined}
        onBack={() => undefined}
        onPlaceOrder={() => undefined}
      />
    </PaymentDisplayCurrencyProvider>,
  );

const topTotal = () => screen.getByTestId("pay-order-total").textContent ?? "";
const sideTotal = () => document.querySelector("[data-recap-total]")?.textContent ?? "";
const fastTrackRow = () => screen.getByText("Fast Track processing").closest("[data-recap-line]")?.textContent ?? "";

describe("charged Ziina total", () => {
  afterEach(() => {
    cleanup();
    catalog.mode = "pending";
    catalog.release = () => undefined;
    activeQuote.preview = quote;
  });

  it("shows the Ziina quote, including fast track, while the catalog request is still pending and after it returns the card price", async () => {
    const user = userEvent.setup();
    catalog.mode = "pending";
    renderTotals();
    expect(topTotal()).toMatch(/NGN\s*470,465\.00/);
    expect(sideTotal()).toMatch(/470,465\.00/);
    expect(fastTrackRow()).toMatch(/NGN\s*138,015\.00/);
    await user.click(screen.getByRole("radio", { name: /Ziina/ }));
    await waitFor(() => expect(topTotal()).toMatch(/USD\s*350\.00/));
    await waitFor(() => expect(sideTotal()).toMatch(/USD\s*350\.00/));
    expect(topTotal()).not.toMatch(/250\.00|470,465\.00/);
    expect(sideTotal()).not.toMatch(/250\.00/);
    expect(screen.getByRole("radio", { name: /Pay in USD/ }).closest("label")?.textContent).toMatch(/350\.00/);
    expect(screen.queryByText("Total at checkout")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Visa details couldn't be loaded.")).toBeNull();
    expect(fastTrackRow()).toMatch(/USD\s*100\.00/);
    expect(fastTrackRow()).not.toMatch(/NGN|138,015/);
    await user.click(screen.getByRole("radio", { name: /Pay in AED/ }));
    await waitFor(() => expect(fastTrackRow()).toMatch(/AED\s*367\.00/));
    expect(fastTrackRow()).not.toMatch(/NGN|138,015|USD/);
    await user.click(screen.getByRole("radio", { name: /Pay in USD/ }));
    await waitFor(() => expect(fastTrackRow()).toMatch(/USD\s*100\.00/));
    catalog.release();
    await waitFor(() => expect(document.body.textContent).toMatch(/30 Days - Single Entry/));
    await waitFor(() => expect(sideTotal()).toMatch(/USD\s*350\.00/));
    expect(screen.getByText(/30 Days - Single Entry/).closest("[data-recap-line]")?.textContent).toMatch(/250\.00/);
    expect(screen.queryByText("Total at checkout")).toBeNull();
    expect(topTotal()).toMatch(/USD\s*350\.00/);
    expect(topTotal()).not.toMatch(/250\.00/);
    expect(sideTotal()).not.toMatch(/250\.00/);
  });

  it("keeps the Ziina AED quote when the catalog request fails, and Stripe keeps its quote with extras", async () => {
    const user = userEvent.setup();
    catalog.mode = "fail";
    renderTotals();
    await user.click(screen.getByRole("radio", { name: /Ziina/ }));
    await user.click(screen.getByRole("radio", { name: /Pay in AED/ }));
    await waitFor(() => expect(topTotal()).toMatch(/AED\s*1,286\.00/));
    expect(sideTotal()).toMatch(/AED\s*1,286\.00/);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Visa details couldn't be loaded.");
    expect(alert.textContent).not.toMatch(/svc-1|Invalid JSON/);
    expect(screen.getByText("Name")).toBeInTheDocument();
    expect(screen.getByText("Email")).toBeInTheDocument();
    expect(screen.getByText("Date of birth")).toBeInTheDocument();
    expect(screen.getByText("Passport")).toBeInTheDocument();
    expect(topTotal()).not.toMatch(/470,465\.00/);
    await user.click(screen.getByRole("radio", { name: /Card, Apple Pay, and Google Pay/ }));
    await waitFor(() => expect(topTotal()).toMatch(/NGN\s*470,465\.00/));
    expect(sideTotal()).toMatch(/470,465\.00/);
    expect(topTotal()).not.toMatch(/AED|USD/);
  });

  it("leaves the fast-track amount blank when that currency has no stored price", async () => {
    const user = userEvent.setup();
    catalog.mode = "card";
    const extra = quote.availableExtras[0];
    if (!extra) throw new Error("missing fast track");
    activeQuote.preview = {
      ...quote,
      availableExtras: [{ ...extra, prices: [{ currency: "NGN", amountMinor: "13801500" }] }],
    };
    renderTotals();
    await user.click(screen.getByRole("radio", { name: /Ziina/ }));
    await waitFor(() => expect(topTotal()).toMatch(/USD\s*350\.00/));
    expect(fastTrackRow()).toMatch(/Fast Track processing/);
    expect(fastTrackRow()).not.toMatch(/NGN|138,015|USD|\$/);
  });
});
