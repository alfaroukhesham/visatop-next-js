/** @vitest-environment jsdom */

import type { ComponentProps } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
  locale: (typeof FALLBACK_CUSTOMER_LOCALE_SLUGS)[number] = "en",
  onPlaceOrder = vi.fn(),
  extra: Partial<ComponentProps<typeof PaymentProviderChoice>> = {},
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
          onBack={extra.onBack ?? (() => undefined)}
          {...extra}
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
    expect(screen.getAllByText(/naira/i).length).toBeGreaterThan(0);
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
    expect(screen.getAllByText(/rand/i).length).toBeGreaterThan(0);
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

  it("lists Nigeria and South Africa currencies on collapsed rows", async () => {
    const user = userEvent.setup();
    renderChoice(nigeria);
    const stripe = screen.getByTestId("payment-choice-stripe");
    const ziina = screen.getByTestId("payment-choice-ziina");
    expect(screen.getByRole("radio", { name: /Ziina/ })).toHaveAttribute("aria-checked", "false");
    expect(stripe).toHaveTextContent("NGN");
    expect(ziina).toHaveTextContent("USD / AED");
    await user.click(screen.getByRole("radio", { name: /Ziina/ }));
    expect(screen.getByTestId("payment-choice-stripe")).toHaveTextContent("NGN");
    expect(screen.getByTestId("payment-choice-ziina")).toHaveTextContent("USD / AED");
    cleanup();
    renderChoice(southAfrica);
    expect(screen.getByTestId("payment-choice-stripe")).toHaveTextContent("ZAR");
    const zaZiina = screen.getByTestId("payment-choice-ziina");
    expect(zaZiina).toHaveTextContent("USD / AED");
    expect(screen.getByRole("radio", { name: /Ziina/ })).toHaveAttribute("aria-checked", "false");
  });

  it("lists each provider's currencies in every customer language, including Arabic", () => {
    for (const locale of FALLBACK_CUSTOMER_LOCALE_SLUGS) {
      const view = renderChoice(nigeria, locale);
      const root = view.container.querySelector("[dir]") ?? view.container;
      if (locale === "ar") expect(root).toHaveAttribute("dir", "rtl");
      const ziina = screen.getByTestId("payment-choice-ziina");
      const stripe = screen.getByTestId("payment-choice-stripe");
      expect(screen.queryByTestId("payment-express-checkout")).toBeNull();
      expect(ziina).toHaveTextContent("USD / AED");
      expect(stripe).toHaveTextContent("NGN");
      expect(screen.getByRole("radio", { name: /USD/ })).toHaveAttribute("aria-checked", "false");
      cleanup();
    }
  });

  it("does not show a Link label until Stripe's express checkout is mounted", () => {
    renderChoice(nigeria);
    expect(screen.queryByTestId("payment-express-checkout")).toBeNull();
    expect(screen.queryByRole("button", { name: "Link" })).toBeNull();
    expect(screen.queryByText("OR")).toBeNull();
    expect(screen.getByText(/Card, Apple Pay, Google Pay, and Link/)).toBeInTheDocument();
  });

  it("keeps Ziina selectable while the express checkout slot is showing", async () => {
    const user = userEvent.setup();
    renderChoice(nigeria, "en", vi.fn(), {
      expressCheckout: <button type="button">Link</button>,
      sessionCurrency: "NGN",
    });
    expect(screen.getByRole("button", { name: "Link" })).toBeInTheDocument();
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "true");
    expect(screen.getByRole("radio", { name: /2,500\.00/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Card, Apple Pay, and Google Pay/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await user.click(screen.getByRole("radio", { name: /Ziina/ }));
    expect(screen.getByRole("radio", { name: /Ziina/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Card, Apple Pay, and Google Pay/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.getByRole("button", { name: "Link", hidden: true })).toBeInTheDocument();
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "false");
    expect(screen.getByRole("radio", { name: /180\.00/ })).toBeChecked();
    expect(screen.getByText("OR").compareDocumentPosition(screen.getByTestId("payment-choice-ziina")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("ignores Place order and Back while a payment confirm is in flight", () => {
    const onPlaceOrder = vi.fn();
    const onBack = vi.fn();
    renderChoice(nigeria, "en", onPlaceOrder, { paying: true, onBack });
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onPlaceOrder).not.toHaveBeenCalled();
    expect(onBack).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Place order" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Back" })).toBeDisabled();
  });

  it("places the Link button under Express checkout and above the card option", () => {
    renderChoice(nigeria, "en", vi.fn(), {
      expressCheckout: <button type="button">Link</button>,
    });
    const row = screen.getByTestId("payment-express-checkout");
    expect(row.tagName).toBe("DIV");
    expect(row.className).not.toMatch(/\bborder\b/);
    expect(row.className).not.toMatch(/bg-white/);
    const heading = screen.getByRole("heading", { name: "Express checkout" });
    expect(heading.tagName).toBe("H3");
    expect(heading.className).toMatch(/text-sm!/);
    const link = screen.getByRole("button", { name: "Link" });
    expect(row).toContainElement(link);
    expect(screen.getByText("OR")).toBeInTheDocument();
    expect(row.compareDocumentPosition(screen.getByText("OR")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("OR").compareDocumentPosition(screen.getByTestId("payment-choice-stripe")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("disables Back and Place order while cancel is in flight", () => {
    const onBack = vi.fn();
    const onPlaceOrder = vi.fn();
    renderChoice(nigeria, "en", onPlaceOrder, { cancelLocked: true, onBack });
    expect(screen.getByRole("button", { name: "Back" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Place order" })).toBeDisabled();
  });

  it("shows a restored Ziina widget with Ziina selected", () => {
    renderChoice(nigeria, "en", vi.fn(), {
      lockedSelection: { provider: "ziina", currency: "USD" },
      ziinaForm: <iframe title="payment.iframeTitle" />,
    });
    expect(screen.getByRole("radio", { name: /Ziina/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Card, Apple Pay/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByTitle("payment.iframeTitle")).toBeInTheDocument();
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
