/** @vitest-environment jsdom */

import { useState, type ComponentProps, type FC } from "react";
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
  "payment.useLink",
  "payment.ziinaOption",
  "payment.ziinaMethods",
  "payment.currenciesLabel",
  "payment.payInCurrency",
  "payment.placeOrder",
  "payment.secureCardLine",
  "payment.secureZiinaLine",
  "payment.cardDetailsRequired",
  "payment.stripeFormPending",
  "payment.ziinaFormPending",
  "payment.resumeHint",
  "payment.continuePayment",
  "payment.applePayOption",
  "payment.googlePayOption",
  "payment.payingIn",
  "payment.chargesInUsd",
  "payment.continueToPayment",
  "payment.reviewOrder",
  "payment.jumpAnnouncement",
  "payment.stickyTotalCard",
  "payment.stickyTotalZiina",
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
          {...extra}
        />
      </CustomerI18nProvider>
    </div>,
  );
};

describe("PaymentProviderChoice", () => {
  afterEach(() => cleanup());

  it("opens Credit/Debit Cards and charges Ziina in its journey currency", async () => {
    const user = userEvent.setup();
    const onPlaceOrder = vi.fn();
    renderChoice(nigeria, "en", onPlaceOrder);
    const stripe = screen.getByRole("radio", { name: /Credit\/Debit Cards/ });
    expect(stripe).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("payment-paying-in")).toHaveTextContent(/naira/i);
    expect(screen.getByTestId("payment-paying-in")).toHaveTextContent(/NGN/);
    expect(screen.queryByRole("radio", { name: /Pay in/ })).toBeNull();
    expect(screen.getByText(/The secure card form opens here/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /^Ziina/ }));
    expect(screen.getByRole("radio", { name: /^Ziina/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("payment-paying-in")).toHaveTextContent(/US Dollar/);
    expect(screen.queryByText(/dirham/i)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Place order" }));
    expect(onPlaceOrder).toHaveBeenCalledWith({ provider: "ziina", currency: "USD" });
  });

  it("shows South Africa on Stripe in rand without a currency choice", () => {
    renderChoice(southAfrica);
    expect(screen.getByRole("radio", { name: /Credit\/Debit Cards/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("payment-paying-in")).toHaveTextContent(/rand/i);
    expect(screen.queryByRole("radio", { name: /Pay in/ })).toBeNull();
  });

  it("uses the journey currency for other countries and does not offer a second currency", async () => {
    const user = userEvent.setup();
    renderChoice(otherCountry, "en", vi.fn(), { catalogCurrency: "AED" });
    expect(screen.getByTestId("payment-paying-in")).toHaveTextContent(/UAE Dirham/);
    expect(screen.getByTestId("payment-paying-in")).toHaveTextContent(/AED/);
    await user.click(screen.getByRole("radio", { name: /^Ziina/ }));
    expect(screen.getByTestId("payment-paying-in")).toHaveTextContent(/UAE Dirham/);
    expect(screen.queryByRole("radio", { name: /Pay in/ })).toBeNull();
  });

  it("renders the Arabic title right to left", () => {
    const { container } = renderChoice(nigeria, "ar");
    expect(container.querySelector("[dir='rtl']")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "تفاصيل الدفع" })).toBeInTheDocument();
  });

  it("does not print currency codes on the payment rows", async () => {
    const user = userEvent.setup();
    renderChoice(nigeria);
    const stripe = screen.getByTestId("payment-choice-stripe");
    const ziina = screen.getByTestId("payment-choice-ziina");
    expect(screen.getByRole("radio", { name: /^Ziina/ })).toHaveAttribute("aria-checked", "false");
    expect(stripe).not.toHaveTextContent("USD / AED");
    expect(ziina).not.toHaveTextContent("USD / AED");
    expect(screen.getByRole("img", { name: "Visa" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Mastercard" })).toBeInTheDocument();
    expect(screen.getByTestId("payment-choice-stripe").querySelector("text")).toBeNull();
    expect(screen.queryByText(/^Visa$/)).toBeNull();
    await user.click(screen.getByRole("radio", { name: /^Ziina/ }));
    expect(screen.getByTestId("payment-choice-stripe")).not.toHaveTextContent("NGN");
    expect(screen.getByRole("img", { name: "Ziina" })).toBeInTheDocument();
  });

  it("keeps the card label in every customer language and does not offer currency radios", () => {
    for (const locale of FALLBACK_CUSTOMER_LOCALE_SLUGS) {
      const view = renderChoice(nigeria, locale);
      const root = view.container.querySelector("[dir]") ?? view.container;
      if (locale === "ar") expect(root).toHaveAttribute("dir", "rtl");
      expect(screen.queryByTestId("payment-express-checkout")).toBeNull();
      const label = lookupCustomerMessage(getCustomerI18nBundle(locale).messages, "payment.stripeOption") ?? "Credit";
      const pattern = new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      expect(screen.getByRole("radio", { name: pattern })).toHaveAttribute("aria-checked", "true");
      expect(screen.queryByRole("radio", { name: /USD/ })).toBeNull();
      cleanup();
    }
  });

  it("does not show a Link label until Stripe's express checkout is mounted", () => {
    renderChoice(nigeria);
    expect(screen.queryByTestId("payment-express-checkout")).toBeNull();
    expect(screen.queryByRole("button", { name: "Link" })).toBeNull();
    expect(screen.queryByText("OR")).toBeNull();
    expect(screen.queryByText(/Card, Apple Pay, Google Pay, and Link/)).toBeNull();
    expect(screen.getByTestId("payment-choice-apple-pay")).toBeInTheDocument();
    expect(screen.getByTestId("payment-choice-google-pay")).toBeInTheDocument();
  });

  it("keeps Ziina selectable while the express checkout slot is showing", async () => {
    const user = userEvent.setup();
    renderChoice(nigeria, "en", vi.fn(), {
      expressCheckout: <button type="button">Link</button>,
      sessionCurrency: "NGN",
    });
    expect(screen.getByRole("button", { name: "Link" })).toBeInTheDocument();
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "true");
    expect(screen.getByTestId("payment-paying-in")).toHaveTextContent(/2,500\.00/);
    expect(screen.getByRole("radio", { name: /Credit\/Debit Cards/ })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("radio", { name: /^Ziina/ }));
    expect(screen.getByRole("radio", { name: /^Ziina/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Credit\/Debit Cards/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByTestId("payment-express-box")).toHaveAttribute("data-collapsed", "true");
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "false");
    expect(screen.queryByRole("button", { name: "Link" })).toBeNull();
    expect(screen.getByTestId("payment-paying-in")).toHaveTextContent(/180\.00/);
    expect(screen.getByText("OR").compareDocumentPosition(screen.getByTestId("payment-choice-ziina")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: /Credit\/Debit Cards/ }));
    expect(screen.getByTestId("payment-express-box")).toHaveAttribute("data-collapsed", "true");
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "false");
    await user.click(screen.getByRole("button", { name: "Express Checkout" }));
    expect(screen.getByRole("button", { name: "Express Checkout" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("radio", { name: /^Ziina/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByTestId("payment-express-box")).toHaveAttribute("data-collapsed", "false");
    expect(screen.getByRole("button", { name: "Link" })).toBeEnabled();
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "true");
    expect(screen.getByTestId("payment-paying-in")).toHaveTextContent(/2,500\.00/);
  });

  it("ignores Place order while a payment confirm is in flight and shows no in-card Back", () => {
    const onPlaceOrder = vi.fn();
    renderChoice(nigeria, "en", onPlaceOrder, { paying: true });
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    expect(onPlaceOrder).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Place order" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
  });

  it("places the Link button under Express checkout and above the card option", () => {
    renderChoice(nigeria, "en", vi.fn(), {
      expressCheckout: <button type="button">Link</button>,
    });
    const row = screen.getByTestId("payment-express-box");
    expect(row.tagName).toBe("DIV");
    expect(row.className).toMatch(/\bborder\b/);
    expect(row).toContainElement(screen.getByTestId("payment-express-checkout"));
    const heading = screen.getByRole("heading", { name: "Express Checkout" });
    expect(heading.tagName).toBe("H3");
    expect(heading.className).toMatch(/text-sm!/);
    const link = screen.getByRole("button", { name: "Link" });
    expect(screen.getByTestId("payment-express-checkout")).toContainElement(link);
    expect(screen.getByText("OR")).toBeInTheDocument();
    expect(row.compareDocumentPosition(screen.getByText("OR")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("OR").compareDocumentPosition(screen.getByTestId("payment-choice-stripe")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("disables Place order while cancel is in flight and shows no in-card Back", () => {
    const onPlaceOrder = vi.fn();
    renderChoice(nigeria, "en", onPlaceOrder, { cancelLocked: true });
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Place order" })).toBeDisabled();
  });

  it("shows a restored Ziina widget with Ziina selected", () => {
    renderChoice(nigeria, "en", vi.fn(), {
      lockedSelection: { provider: "ziina", currency: "USD" },
      ziinaForm: <iframe title="payment.iframeTitle" />,
    });
    expect(screen.getByRole("radio", { name: /Ziina/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Credit\/Debit Cards/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByTitle("payment.iframeTitle")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Place order" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    expect(screen.getByText("Pay securely with Ziina. All transactions are encrypted.")).toBeInTheDocument();
  });

  it("shows Continue payment for a resumed card checkout and no in-card Back", () => {
    renderChoice(southAfrica, "en", vi.fn(), {
      catalogCurrency: "ZAR",
      resume: true,
      choices: [
        {
          provider: "stripe",
          isDefault: true,
          defaultCurrency: "ZAR",
          currencies: [{ code: "ZAR", amountMinor: "1500" }],
        },
        ...southAfrica.filter((choice) => choice.provider === "ziina"),
      ],
    });
    expect(screen.getByTestId("payment-paying-in")).toHaveTextContent(/ZAR\s*15\.00/);
    expect(screen.getByText("The secure card form opens here, on this page, when you place the order.")).toBeInTheDocument();
    expect(screen.getByText("Your application is saved. Payment opens on this page only when you continue.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue payment" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Apple Pay/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Google Pay/ })).toBeInTheDocument();
  });

  it("keeps Place order enabled when the Stripe card form is not mounted yet", () => {
    const onPlaceOrder = vi.fn();
    renderChoice(nigeria, "en", onPlaceOrder);
    const place = screen.getByRole("button", { name: "Place order" });
    expect(place).toBeEnabled();
    fireEvent.click(place);
    expect(onPlaceOrder).toHaveBeenCalledWith({ provider: "stripe", currency: "NGN" });
    expect(screen.getByText("Pay securely with your card. All transactions are encrypted.")).toBeInTheDocument();
  });

  it("enables Place order once the Stripe card form is ready", () => {
    renderChoice(nigeria, "en", vi.fn(), {
      stripeCheckout: "ready",
      stripeForm: <div data-testid="card-form" />,
    });
    expect(screen.getByRole("button", { name: "Place order" })).toBeEnabled();
  });

  it("keeps Place order disabled while Stripe is still loading", () => {
    renderChoice(nigeria, "en", vi.fn(), {
      stripeCheckout: "loading",
      stripeForm: <div />,
    });
    expect(screen.getByRole("button", { name: "Place order" })).toBeDisabled();
  });

  it("enables Place order for Ziina and uses the Ziina footnote", async () => {
    const user = userEvent.setup();
    const onPlaceOrder = vi.fn();
    renderChoice(nigeria, "en", onPlaceOrder);
    await user.click(screen.getByRole("radio", { name: /Ziina/ }));
    const place = screen.getByRole("button", { name: "Place order" });
    expect(place).toBeEnabled();
    expect(screen.getByText("Pay securely with Ziina. All transactions are encrypted.")).toBeInTheDocument();
    const form = place.closest("form");
    expect(form).not.toBeNull();
    const submitted = vi.fn((event: Event) => event.preventDefault());
    form?.addEventListener("submit", submitted);
    await user.click(place);
    expect(submitted).not.toHaveBeenCalled();
    expect(onPlaceOrder).toHaveBeenCalledWith({ provider: "ziina", currency: "USD" });
  });

  it("shows the Terms prompt as soon as the box is unticked and blocks Place order", async () => {
    const user = userEvent.setup();
    const onPlaceOrder = vi.fn();
    const TermsHarness: FC = () => {
      const [accepted, setAccepted] = useState(true);
      const [error, setError] = useState<string | null>(null);
      const bundle = getCustomerI18nBundle("en");
      return (
        <CustomerI18nProvider locale="en" messages={bundle.messages} fallback={bundle.fallback}>
          <PaymentProviderChoice
            choices={nigeria}
            termsAccepted={accepted}
            onTermsAcceptedChange={setAccepted}
            termsError={error}
            onTermsError={setError}
            stripeCheckout="ready"
            stripeForm={<div />}
            onPlaceOrder={onPlaceOrder}
          />
        </CustomerI18nProvider>
      );
    };
    render(<TermsHarness />);
    expect(screen.getByRole("checkbox")).toBeChecked();
    await user.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.getByRole("alert")).toHaveTextContent(/terms of use/i);
    await user.click(screen.getByRole("button", { name: "Place order" }));
    expect(onPlaceOrder).not.toHaveBeenCalled();
    await user.click(screen.getByRole("checkbox"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("orders Link, card, Ziina, Apple Pay and Google Pay, with Link as the only express method", () => {
    renderChoice(otherCountry, "en", vi.fn(), {
      catalogCurrency: "USD",
      expressCheckout: <button type="button">Link</button>,
      stripeForm: <div data-testid="card-form" />,
    });
    const express = screen.getByTestId("payment-express-checkout");
    const or = screen.getByTestId("payment-express-or");
    const card = screen.getByTestId("payment-choice-stripe");
    const ziina = screen.getByTestId("payment-choice-ziina");
    const apple = screen.getByTestId("payment-choice-apple-pay");
    const google = screen.getByTestId("payment-choice-google-pay");
    expect(express).toContainElement(screen.getByRole("button", { name: "Link" }));
    expect(express.compareDocumentPosition(or) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(or.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.compareDocumentPosition(ziina) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ziina.compareDocumentPosition(apple) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(apple.compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card).toContainElement(screen.getByTestId("card-form"));
    expect(screen.queryByText("Fincra")).toBeNull();
    expect(screen.queryByRole("radio", { name: /Pay in/ })).toBeNull();
    expect(screen.getByTestId("payment-paying-in")).toHaveTextContent("Paying in US Dollar");
  });

  it("shows Apple Pay and Google Pay when the browser cannot use them", async () => {
    const user = userEvent.setup();
    const onExpressModeChange = vi.fn();
    renderChoice(nigeria, "en", vi.fn(), {
      expressCheckout: <button type="button">Link</button>,
      onExpressModeChange,
    });
    expect(screen.getByTestId("payment-choice-apple-pay")).toBeInTheDocument();
    expect(screen.getByTestId("payment-choice-google-pay")).toBeInTheDocument();
    expect(screen.getByTestId("payment-express-checkout")).toContainElement(
      screen.getByRole("button", { name: /^Link$/ }),
    );
    expect(screen.getByTestId("payment-choice-apple-pay")).not.toContainElement(
      screen.getByRole("button", { name: /^Link$/ }),
    );
    await user.click(screen.getByRole("radio", { name: "Apple Pay" }));
    expect(onExpressModeChange).toHaveBeenCalledWith("apple_pay");
    const walletElement = screen.getByRole("button", { name: /^Link$/ });
    expect(screen.getByTestId("payment-choice-apple-pay")).toContainElement(walletElement);
    expect(screen.getByTestId("payment-choice-google-pay")).not.toContainElement(walletElement);
    expect(screen.getByTestId("payment-express-box")).toContainElement(screen.getByTestId("payment-express-link"));
    expect(screen.getByTestId("payment-express-link")).toHaveTextContent("Switch to Link");
    expect(screen.getByTestId("payment-express-link")).not.toHaveTextContent(/pay securely/i);
    expect(screen.getByTestId("payment-choice-apple-pay")).not.toContainElement(screen.getByTestId("payment-express-link"));
    expect(screen.queryByTestId("payment-express-reserve")).toBeNull();
    expect(screen.getByRole("heading", { name: "Express Checkout" })).toBeInTheDocument();
    expect(screen.getByTestId("payment-express-or")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Place order" })).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Google Pay" }));
    expect(onExpressModeChange).toHaveBeenCalledWith("google_pay");
    expect(screen.getByTestId("payment-choice-google-pay")).toContainElement(
      screen.getByRole("button", { name: /^Link$/ }),
    );
    expect(screen.getByTestId("payment-choice-apple-pay")).not.toContainElement(
      screen.getByRole("button", { name: /^Link$/ }),
    );
    await user.click(screen.getByRole("button", { name: "Switch to Link" }));
    expect(onExpressModeChange).toHaveBeenCalledWith("link");
    expect(screen.queryByTestId("payment-express-link")).toBeNull();
    expect(screen.getByTestId("payment-express-checkout")).toContainElement(
      screen.getByRole("button", { name: /^Link$/ }),
    );
    expect(screen.getByTestId("payment-choice-apple-pay")).not.toContainElement(
      screen.getByRole("button", { name: /^Link$/ }),
    );
    expect(screen.getByTestId("payment-choice-google-pay")).not.toContainElement(
      screen.getByRole("button", { name: /^Link$/ }),
    );
  });

  it("keeps Place order when a wallet is chosen before the Stripe element exists", async () => {
    const user = userEvent.setup();
    renderChoice(nigeria, "en", vi.fn());
    expect(screen.getByText("The secure card form opens here, on this page, when you place the order.")).toBeInTheDocument();
    const ziina = screen.getByTestId("payment-choice-ziina");
    const apple = screen.getByTestId("payment-choice-apple-pay");
    const google = screen.getByTestId("payment-choice-google-pay");
    expect(ziina.compareDocumentPosition(apple) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(apple.compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId("payment-express-checkout")).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Apple Pay" }));
    expect(screen.getByRole("radio", { name: "Apple Pay" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Place order" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Google Pay" }));
    expect(screen.getByRole("radio", { name: "Google Pay" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Place order" })).toBeInTheDocument();
  });

  it("keeps Link collapsed when a wallet is opened after Ziina", async () => {
    const user = userEvent.setup();
    renderChoice(nigeria, "en", vi.fn(), {
      expressCheckout: <button type="button">Wallet</button>,
    });
    await user.click(screen.getByRole("radio", { name: /^Ziina/ }));
    await user.click(screen.getByRole("radio", { name: /Apple Pay/ }));
    expect(screen.getByTestId("payment-express-box")).toHaveAttribute("data-collapsed", "true");
    expect(screen.queryByRole("button", { name: "Switch to Link" })).toBeNull();
    expect(screen.getByTestId("payment-choice-apple-pay")).toContainElement(screen.getByRole("button", { name: "Wallet" }));
    await user.click(screen.getByRole("radio", { name: /Google Pay/ }));
    expect(screen.getByTestId("payment-express-box")).toHaveAttribute("data-collapsed", "true");
    expect(screen.queryByRole("button", { name: "Switch to Link" })).toBeNull();
    expect(screen.getByTestId("payment-choice-google-pay")).toContainElement(screen.getByRole("button", { name: "Wallet" }));
  });

  it("translates the Link switch on the Arabic page", async () => {
    const user = userEvent.setup();
    renderChoice(nigeria, "ar", vi.fn(), {
      expressCheckout: <button type="button">Link</button>,
    });
    expect(screen.getByRole("radio", { name: "Apple Pay" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Google Pay" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Apple Pay" }));
    const link = screen.getByTestId("payment-express-link");
    expect(link).toHaveTextContent("التبديل إلى Link");
    expect(link).not.toHaveTextContent("Pay securely");
    expect(link).not.toHaveTextContent("Switch to Link");
  });

  it("tells the customer when Ziina falls back to US dollars", () => {
    renderChoice(nigeria, "en", vi.fn(), { catalogCurrency: "NGN" });
    expect(screen.queryByTestId("payment-currency-fallback")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /^Ziina/ }));
    expect(screen.getByTestId("payment-paying-in")).toHaveTextContent(/US Dollar/);
    expect(screen.getByTestId("payment-currency-fallback")).toHaveTextContent(/US Dollar/);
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
