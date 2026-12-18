/** @vitest-environment jsdom */

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerI18nProvider } from "@/components/client/customer-i18n-provider";
import { PaymentProviderChoice } from "@/components/apply/payment-provider-choice";
import { FALLBACK_CUSTOMER_LOCALE_SLUGS } from "@/lib/i18n/customer-locale";
import { lookupCustomerMessage } from "@/lib/i18n/customer-messages";
import { getCustomerI18nBundle } from "@/lib/i18n/load-customer-catalog";
import type { TPublicPaymentChoice } from "@/lib/applications/public-application";

const nigeria: TPublicPaymentChoice[] = [
  {
    provider: "stripe",
    isDefault: true,
    defaultCurrency: "NGN",
    currencies: [{ code: "NGN", amountMinor: "250000" }],
  },
  {
    provider: "ziina",
    isDefault: false,
    defaultCurrency: "USD",
    currencies: [
      { code: "USD", amountMinor: "18000" },
      { code: "AED", amountMinor: "66120" },
    ],
  },
];

const southAfrica: TPublicPaymentChoice[] = [
  {
    provider: "stripe",
    isDefault: true,
    defaultCurrency: "ZAR",
    currencies: [{ code: "ZAR", amountMinor: "150000" }],
  },
  {
    provider: "ziina",
    isDefault: false,
    defaultCurrency: "USD",
    currencies: [{ code: "USD", amountMinor: null }, { code: "AED", amountMinor: null }],
  },
];

const otherCountry: TPublicPaymentChoice[] = [
  {
    provider: "stripe",
    isDefault: true,
    defaultCurrency: "USD",
    currencies: [
      { code: "USD", amountMinor: "18000" },
      { code: "AED", amountMinor: "66120" },
    ],
  },
  {
    provider: "ziina",
    isDefault: false,
    defaultCurrency: "USD",
    currencies: [
      { code: "USD", amountMinor: "18000" },
      { code: "AED", amountMinor: "66120" },
    ],
  },
];

const KEYS = [
  "payment.detailsTitle",
  "payment.expressCheckout",
  "payment.expressOr",
  "payment.choiceIntro",
  "payment.recommended",
  "payment.stripeOption",
  "payment.stripeMethods",
  "payment.linkExpress",
  "payment.ziinaOption",
  "payment.ziinaMethods",
  "payment.currenciesLabel",
  "payment.payInCurrency",
  "payment.placeOrder",
  "payment.back",
  "payment.secureCardLine",
  "payment.stripeFormPending",
  "payment.ziinaFormPending",
  "payment.resumeHint",
  "payment.continuePayment",
] as const;

const renderChoice = (
  choices: TPublicPaymentChoice[],
  locale: "en" | "ar" = "en",
  onPlaceOrder = vi.fn(),
) => {
  const bundle = getCustomerI18nBundle(locale);
  return render(
    <div dir={locale === "ar" ? "rtl" : "ltr"}>
      <CustomerI18nProvider locale={locale} messages={bundle.messages} fallback={bundle.fallback}>
        <PaymentProviderChoice
          choices={choices}
          termsAccepted
          onTermsAcceptedChange={() => undefined}
          termsError={null}
          onTermsError={() => undefined}
          onPlaceOrder={onPlaceOrder}
          onBack={() => undefined}
        />
      </CustomerI18nProvider>
    </div>,
  );
};

describe("PaymentProviderChoice", () => {
  afterEach(() => cleanup());

  it("selects Stripe in NGN first and expands Ziina in USD and AED", async () => {
    const user = userEvent.setup();
    const onPlaceOrder = vi.fn();
    renderChoice(nigeria, "en", onPlaceOrder);
    const stripe = screen.getByRole("radio", { name: /Card, Apple Pay, and Google Pay/ });
    expect(stripe).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/naira/i)).toBeInTheDocument();
    expect(screen.getByText(/The secure card form opens here/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Ziina/ }));
    expect(screen.getByRole("radio", { name: /Ziina/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/dollar/i)).toBeInTheDocument();
    expect(screen.getByText(/dirham/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Place order" }));
    expect(onPlaceOrder).toHaveBeenCalledWith({ provider: "ziina", currency: "USD" });
  });

  it("shows South Africa on Stripe in rand", () => {
    renderChoice(southAfrica);
    expect(screen.getByRole("radio", { name: /Card, Apple Pay, and Google Pay/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByText(/rand/i)).toBeInTheDocument();
  });

  it("lists USD and AED on both providers for other countries", async () => {
    const user = userEvent.setup();
    renderChoice(otherCountry);
    expect(screen.getAllByText(/dollar/i).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("radio", { name: /Ziina/ }));
    expect(screen.getAllByText(/dirham/i).length).toBeGreaterThan(0);
  });

  it("renders the Arabic title right to left", () => {
    const { container } = renderChoice(nigeria, "ar");
    expect(container.querySelector("[dir='rtl']")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "تفاصيل الدفع" })).toBeInTheDocument();
  });
});

describe("payment choice copy", () => {
  it("exists in every customer language", () => {
    for (const locale of FALLBACK_CUSTOMER_LOCALE_SLUGS) {
      const bundle = getCustomerI18nBundle(locale);
      for (const key of KEYS) {
        expect(lookupCustomerMessage(bundle.messages, key), `${locale} ${key}`).toEqual(expect.any(String));
      }
    }
  });
});
