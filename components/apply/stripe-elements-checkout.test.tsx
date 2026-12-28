/** @vitest-environment jsdom */

import { useLayoutEffect, useRef, useState, type FC, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerI18nProvider } from "@/components/client/customer-i18n-provider";
import { PaymentDisplayCurrencyProvider, usePaymentDisplayCurrency } from "@/components/apply/payment-display-currency";
import { StripeElementsCheckout, StripeSessionChoice } from "@/components/apply/stripe-elements-checkout";
import { getCustomerI18nBundle } from "@/lib/i18n/load-customer-catalog";
import type { TPublicPaymentChoice } from "@/lib/applications/public-application";
import {
  checkoutLifecycleSnapshot,
  resetCheckoutLifecycleForTests,
  sendCheckoutExit,
} from "@/lib/analytics/checkout-lifecycle-client";

type TExpressConfirm = (event: { paymentFailed: (payload?: { reason?: string }) => void }) => void;

const harness = vi.hoisted(() => ({
  confirm: vi.fn(),
  validateElements: vi.fn(),
  loadStripe: vi.fn<(publishableKey: string, options?: { locale?: string }) => Promise<Record<string, never>>>(),
  providerOptions: null as { clientSecret?: string } | null,
  expressOptions: null as {
    buttonHeight?: number;
    paymentMethods?: { applePay?: string; googlePay?: string; link?: string };
  } | null,
  mounts: 0,
  wallets: {
    amazonPay: false,
    applePay: false,
    googlePay: false,
    link: true,
    paypal: false,
    klarna: false,
  } as
    | {
        amazonPay: boolean;
        applePay: boolean;
        googlePay: boolean;
        link: boolean;
        paypal: boolean;
        klarna: boolean;
      }
    | undefined,
  state: "success" as "success" | "loading" | "error",
  onConfirm: null as TExpressConfirm | null,
  onCardChange: null as ((event: { complete: boolean }) => void) | null,
}));

vi.mock("@stripe/stripe-js", () => ({
  loadStripe: (publishableKey: string, options?: { locale?: string }) =>
    harness.loadStripe(publishableKey, options),
}));

vi.mock("@stripe/react-stripe-js/checkout", () => ({
  CheckoutElementsProvider: ({
    children,
    options,
  }: {
    children: ReactNode;
    options?: { clientSecret?: string };
  }) => {
    harness.providerOptions = options ?? null;
    return children;
  },
  ExpressCheckoutElement: ({
    onConfirm,
    onReady,
    options,
  }: {
    onConfirm?: TExpressConfirm;
    onReady?: (event: {
      elementType: "expressCheckout";
      availablePaymentMethods: typeof harness.wallets;
    }) => void;
    options?: {
      buttonHeight?: number;
      paymentMethods?: { applePay?: string; googlePay?: string; link?: string };
    };
  }) => {
    const mountId = useRef(0);
    if (mountId.current === 0) {
      harness.mounts += 1;
      mountId.current = harness.mounts;
    }
    harness.onConfirm = onConfirm ?? null;
    harness.expressOptions = options ?? null;
    useLayoutEffect(() => {
      onReady?.({ elementType: "expressCheckout", availablePaymentMethods: harness.wallets });
    }, [onReady]);
    return (
      <button
        type="button"
        data-testid="stripe-link-element"
        data-mount={mountId.current}
        onClick={() => onConfirm?.({ paymentFailed: vi.fn() })}
      >
        Link
        <iframe
          title="Link"
          sandbox=""
          data-testid="stripe-express-frame"
          style={{ height: "8px", width: "320px" }}
        />
      </button>
    );
  },
  PaymentElement: ({ onChange }: { onChange?: (event: { complete: boolean }) => void }) => {
    harness.onCardChange = onChange ?? null;
    return <div data-testid="stripe-card-element" />;
  },
  useCheckoutElements: () => {
    if (harness.state === "loading") return { type: "loading" as const };
    if (harness.state === "error") return { type: "error" as const, error: { message: "Stripe failed to load" } };
    return {
      type: "success" as const,
      checkout: { confirm: harness.confirm, validateElements: harness.validateElements },
    };
  },
}));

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

const ShownTotal: FC = () => {
  const display = usePaymentDisplayCurrency();
  return <p data-testid="shown-total">{display?.total?.text ?? ""}</p>;
};

const renderSession = (
  extra: {
    onOtherProvider?: (selection: { provider: "stripe" | "ziina"; currency: string }) => void;
    onError?: (message: string) => void;
    cancelLocked?: boolean;
    initialSelection?: { provider: "stripe" | "ziina"; currency: string } | null;
  } = {},
) => {
  const bundle = getCustomerI18nBundle("en");
  return render(
    <CustomerI18nProvider locale="en" messages={bundle.messages} fallback={bundle.fallback}>
      <PaymentDisplayCurrencyProvider>
        <ShownTotal />
        <StripeSessionChoice
          applicationId="app-1"
          choices={nigeria}
          termsAccepted
          onTermsAcceptedChange={() => undefined}
          termsError={null}
          onTermsError={() => undefined}
          onError={extra.onError ?? (() => undefined)}
          onOtherProvider={extra.onOtherProvider ?? (() => undefined)}
          sessionCurrency="NGN"
          cancelLocked={extra.cancelLocked}
          initialSelection={extra.initialSelection}
        />
      </PaymentDisplayCurrencyProvider>
    </CustomerI18nProvider>,
  );
};

const clickLink = async () => {
  await act(async () => {
    fireEvent.click(screen.getByTestId("stripe-link-element"));
  });
};

describe("StripeSessionChoice", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    resetCheckoutLifecycleForTests();
    harness.confirm.mockReset();
    harness.validateElements.mockReset();
    harness.state = "success";
    harness.onConfirm = null;
    harness.onCardChange = null;
    harness.providerOptions = null;
    harness.expressOptions = null;
    harness.mounts = 0;
    harness.wallets = {
      amazonPay: false,
      applePay: false,
      googlePay: false,
      link: true,
      paypal: false,
      klarna: false,
    };
    harness.loadStripe.mockClear();
  });

  it("passes the active page locale into Stripe Elements", () => {
    const bundle = getCustomerI18nBundle("ar");
    render(
      <CustomerI18nProvider locale="ar" messages={bundle.messages} fallback={bundle.fallback}>
        <StripeElementsCheckout publishableKey="pk_test" clientSecret="cs_test">
          <div>Checkout</div>
        </StripeElementsCheckout>
      </CustomerI18nProvider>,
    );
    expect(harness.loadStripe).toHaveBeenCalledWith("pk_test", { locale: "ar" });
    expect(harness.providerOptions).toEqual({ clientSecret: "cs_test" });

    const english = getCustomerI18nBundle("en");
    render(
      <CustomerI18nProvider locale="en" messages={english.messages} fallback={english.fallback}>
        <StripeElementsCheckout publishableKey="pk_test" clientSecret="cs_test">
          <div>Checkout</div>
        </StripeElementsCheckout>
      </CustomerI18nProvider>,
    );
    expect(harness.loadStripe).toHaveBeenCalledWith("pk_test", { locale: "en" });
    expect(harness.providerOptions).toEqual({ clientSecret: "cs_test" });
  });

  it("shows both wallet rows when Stripe reports neither wallet, and mounts the selected wallet with always", async () => {
    const user = userEvent.setup();
    harness.wallets = {
      amazonPay: false,
      applePay: false,
      googlePay: false,
      link: true,
      paypal: false,
      klarna: false,
    };
    renderSession();
    expect(screen.getByTestId("payment-choice-apple-pay")).toBeInTheDocument();
    expect(screen.getByTestId("payment-choice-google-pay")).toBeInTheDocument();
    expect(harness.expressOptions).toEqual({
      buttonHeight: 44,
      paymentMethods: { applePay: "never", googlePay: "never", link: "auto" },
    });
    expect(screen.getByTestId("payment-express-checkout")).toContainElement(screen.getByTestId("stripe-link-element"));

    await user.click(screen.getByRole("radio", { name: "Apple Pay" }));
    expect(harness.expressOptions).toEqual({
      buttonHeight: 44,
      paymentMethods: { applePay: "always", googlePay: "never", link: "never" },
    });
    expect(screen.getByTestId("payment-choice-apple-pay")).toContainElement(screen.getByTestId("stripe-link-element"));
    expect(screen.getByTestId("payment-express-box")).not.toContainElement(screen.getByTestId("stripe-link-element"));
    expect(screen.getByTestId("payment-express-box")).toContainElement(screen.getByTestId("payment-express-link"));

    await user.click(screen.getByRole("radio", { name: "Google Pay" }));
    expect(harness.expressOptions).toEqual({
      buttonHeight: 44,
      paymentMethods: { applePay: "never", googlePay: "always", link: "never" },
    });
    expect(screen.getByTestId("payment-choice-google-pay")).toContainElement(screen.getByTestId("stripe-link-element"));
    expect(screen.getByTestId("payment-choice-apple-pay")).not.toContainElement(screen.getByTestId("stripe-link-element"));
  });

  it("shows Express Checkout as Link only", () => {
    renderSession();
    expect(harness.expressOptions).toEqual({
      buttonHeight: 44,
      paymentMethods: {
        applePay: "never",
        googlePay: "never",
        link: "auto",
      },
    });
  });

  it("mounts Express Checkout Link before the provider is locked and keeps Ziina selectable", async () => {
    const user = userEvent.setup();
    renderSession();
    const link = screen.getByTestId("stripe-link-element");
    expect(link).toHaveTextContent("Link");
    expect(screen.getByTestId("stripe-express-checkout")).toContainElement(link);
    expect(harness.expressOptions).toEqual({
      buttonHeight: 44,
      paymentMethods: { applePay: "never", googlePay: "never", link: "auto" },
    });
    expect(screen.getByTestId("stripe-link-element")).toHaveAttribute("data-mount", "2");
    expect(screen.getByTestId("stripe-express-frame")).toHaveStyle({ minHeight: "44px" });
    expect(screen.getByRole("heading", { name: "Express Checkout" })).toBeInTheDocument();
    expect(
      screen.getByTestId("stripe-express-checkout").compareDocumentPosition(screen.getByText("OR")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByTestId("stripe-payment-element")).toContainElement(screen.getByTestId("stripe-card-element"));
    await user.click(screen.getByRole("radio", { name: /Ziina/ }));
    expect(screen.getByRole("radio", { name: /Ziina/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Credit\/Debit Cards/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.getByTestId("stripe-link-element")).toBeInTheDocument();
    expect(screen.getByTestId("payment-express-box")).toHaveAttribute("data-collapsed", "true");
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "false");
    expect(screen.getByRole("button", { name: "Place order" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
  });

  it("remounts Link once after the inert mount opens and keeps that element afterwards", async () => {
    const user = userEvent.setup();
    harness.confirm.mockResolvedValue({ type: "error", error: { message: "Card was declined" } });
    renderSession();
    expect(screen.getByTestId("stripe-link-element")).toHaveAttribute("data-mount", "2");
    expect(harness.mounts).toBe(2);

    await user.click(screen.getByRole("radio", { name: /Ziina/ }));
    await user.click(screen.getByRole("radio", { name: /Credit\/Debit Cards/ }));
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "false");
    expect(screen.getByTestId("stripe-link-element")).toHaveAttribute("data-mount", "2");
    expect(harness.mounts).toBe(2);
    await user.click(screen.getByRole("button", { name: "Express Checkout" }));
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "true");
    expect(harness.mounts).toBe(2);

    await clickLink();
    expect(harness.confirm).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("stripe-link-element")).toHaveAttribute("data-mount", "2");
    expect(harness.mounts).toBe(2);
  });

  it("does not pin an Express Checkout iframe when Stripe reports no wallets", () => {
    harness.wallets = {
      amazonPay: false,
      applePay: false,
      googlePay: false,
      link: false,
      paypal: false,
      klarna: false,
    };
    renderSession();
    expect(screen.getByTestId("stripe-express-frame")).not.toHaveStyle({ minHeight: "44px" });
  });

  it("does not let Link confirm the Stripe session while Ziina is selected", async () => {
    const user = userEvent.setup();
    harness.confirm.mockResolvedValue({ type: "error", error: { message: "Card was declined" } });
    renderSession();
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "true");
    expect(screen.getByTestId("shown-total").textContent).toMatch(/NGN\s*2,500\.00/);
    await clickLink();
    expect(harness.confirm).toHaveBeenCalledTimes(1);
    expect(harness.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ redirect: "always", expressCheckoutConfirmEvent: expect.any(Object) }),
    );
    expect(await screen.findByRole("button", { name: "Place order" })).toBeEnabled();

    await user.click(screen.getByRole("radio", { name: /Ziina/ }));
    expect(screen.getByRole("radio", { name: /Ziina/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("stripe-link-element")).toBeInTheDocument();
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "false");
    expect(screen.getByTestId("shown-total").textContent).toMatch(/USD\s*180\.00/);
    expect(screen.getByTestId("shown-total").textContent).not.toMatch(/2,500\.00/);
    expect(screen.queryByRole("radio", { name: /Pay in/ })).toBeNull();
    await clickLink();
    expect(harness.confirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Express Checkout" }));
    expect(screen.getByTestId("payment-express-box")).toHaveAttribute("data-collapsed", "false");
    expect(screen.getByTestId("shown-total").textContent).toMatch(/NGN\s*2,500\.00/);
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "true");
    await clickLink();
    expect(harness.confirm).toHaveBeenCalledTimes(2);
  });

  it("scrolls to Terms and focuses the checkbox when Link is used before they are accepted", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    const bundle = getCustomerI18nBundle("en");
    const Harness: FC = () => {
      const [accepted, setAccepted] = useState(false);
      const [error, setError] = useState<string | null>(null);
      return (
        <CustomerI18nProvider locale="en" messages={bundle.messages} fallback={bundle.fallback}>
          <PaymentDisplayCurrencyProvider>
            <StripeSessionChoice
              applicationId="app-1"
              choices={nigeria}
              termsAccepted={accepted}
              onTermsAcceptedChange={setAccepted}
              termsError={error}
              onTermsError={setError}
              onError={() => undefined}
              onOtherProvider={() => undefined}
              sessionCurrency="NGN"
            />
          </PaymentDisplayCurrencyProvider>
        </CustomerI18nProvider>
      );
    };
    render(<Harness />);
    await clickLink();
    expect(harness.confirm).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/Terms of Use/);
    expect(document.getElementById("checkout-terms-accepted")).toHaveFocus();
    vi.unstubAllGlobals();
  });

  it("keeps Link closed when Ziina is already selected until Express Checkout is picked", async () => {
    harness.confirm.mockResolvedValue({ type: "error", error: { message: "Card was declined" } });
    renderSession({ initialSelection: { provider: "ziina", currency: "USD" } });
    expect(screen.getByRole("radio", { name: /Ziina/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("stripe-link-element")).toBeInTheDocument();
    expect(screen.getByTestId("payment-express-box")).toHaveAttribute("data-collapsed", "true");
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "false");
    expect(screen.getByTestId("shown-total").textContent).toMatch(/USD\s*180\.00/);
    await clickLink();
    expect(harness.confirm).not.toHaveBeenCalled();
    await userEvent.setup().click(screen.getByRole("button", { name: "Express Checkout" }));
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "true");
    await clickLink();
    expect(harness.confirm).toHaveBeenCalledTimes(1);
  });

  it("does not confirm Link while Stripe checkout is being cancelled", async () => {
    renderSession({ cancelLocked: true });
    expect(screen.getByRole("radio", { name: /Credit\/Debit Cards/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("shown-total").textContent).toMatch(/NGN\s*2,500\.00/);
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "false");
    expect(screen.getByRole("button", { name: "Place order" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    await clickLink();
    expect(harness.confirm).not.toHaveBeenCalled();
    const paymentFailed = vi.fn();
    await act(async () => {
      await harness.onConfirm?.({ paymentFailed });
    });
    expect(harness.confirm).not.toHaveBeenCalled();
    expect(paymentFailed).toHaveBeenCalledWith({ reason: "fail" });
  });

  it("asks Stripe to highlight an incomplete card and stays on the page", async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    harness.validateElements.mockResolvedValue({
      type: "error",
      error: { message: "Your card number is incomplete.", code: "validation_error", validation_errors: [] },
    });
    renderSession({ onError });
    const place = screen.getByRole("button", { name: "Place order" });
    const form = place.closest("form");
    const submitted = vi.fn((event: Event) => event.preventDefault());
    form?.addEventListener("submit", submitted);
    await user.click(place);
    expect(submitted).not.toHaveBeenCalled();
    expect(harness.validateElements).toHaveBeenCalledTimes(1);
    expect(harness.confirm).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith("Enter your card details to place the order.");
    expect(place).toBeEnabled();
  });

  it("does not confirm a remounted empty card that previously reported complete", async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    harness.validateElements.mockResolvedValue({
      type: "error",
      error: { message: "Your card number is incomplete.", code: "validation_error", validation_errors: [] },
    });
    renderSession({ onError });
    act(() => {
      harness.onCardChange?.({ complete: true });
    });
    await user.click(screen.getByRole("radio", { name: /Ziina/ }));
    expect(screen.queryByTestId("stripe-card-element")).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Credit\/Debit Cards/ }));
    expect(screen.getByTestId("stripe-card-element")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Place order" }));
    expect(harness.validateElements).toHaveBeenCalledTimes(1);
    expect(harness.confirm).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith("Enter your card details to place the order.");
  });

  it("disables Place order for the whole confirm and ignores a second click", async () => {
    const user = userEvent.setup();
    let resolveConfirm: (value: { type: "error"; error: { message: string } }) => void = () => undefined;
    harness.confirm.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    harness.validateElements.mockResolvedValue({ type: "success" });
    renderSession();
    act(() => {
      harness.onCardChange?.({ complete: true });
    });
    const place = screen.getByRole("button", { name: "Place order" });
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    await user.click(place);
    expect(harness.validateElements).toHaveBeenCalledTimes(1);
    expect(harness.confirm).toHaveBeenCalledTimes(1);
    expect(harness.confirm).toHaveBeenCalledWith({ redirect: "always" });
    expect(place).toBeDisabled();
    fireEvent.click(place);
    expect(harness.confirm).toHaveBeenCalledTimes(1);
    resolveConfirm({ type: "error", error: { message: "Card was declined" } });
    expect(await screen.findByRole("button", { name: "Place order" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
  });

  it("keeps exit tracking after failed card validation so a later close is recorded", async () => {
    const user = userEvent.setup();
    resetCheckoutLifecycleForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );
    harness.validateElements.mockResolvedValue({
      type: "error",
      error: { message: "Your card number is incomplete.", code: "validation_error", validation_errors: [] },
    });
    renderSession();
    await user.click(screen.getByRole("button", { name: "Place order" }));
    expect(harness.confirm).not.toHaveBeenCalled();
    expect(checkoutLifecycleSnapshot().submitted).toBe(false);
    sendCheckoutExit("app-1", { persisted: false, reason: "pagehide" });
    const names = (fetch as ReturnType<typeof vi.fn>).mock.calls.map((call) => {
      const body = JSON.parse(String(call[1]?.body ?? "{}")) as { eventName?: string };
      return body.eventName;
    });
    expect(names).toContain("checkout_closed");
    vi.unstubAllGlobals();
    resetCheckoutLifecycleForTests();
  });

  it("keeps exit tracking after a declined confirm so a later close is recorded", async () => {
    const user = userEvent.setup();
    resetCheckoutLifecycleForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );
    harness.validateElements.mockResolvedValue({ type: "success" });
    harness.confirm.mockResolvedValue({ type: "error", error: { message: "Card was declined" } });
    renderSession();
    await user.click(screen.getByRole("button", { name: "Place order" }));
    expect(await screen.findByRole("button", { name: "Place order" })).toBeEnabled();
    expect(checkoutLifecycleSnapshot().submitted).toBe(false);
    sendCheckoutExit("app-1", { persisted: false, reason: "pagehide" });
    const names = (fetch as ReturnType<typeof vi.fn>).mock.calls.map((call) => {
      const body = JSON.parse(String(call[1]?.body ?? "{}")) as { eventName?: string };
      return body.eventName;
    });
    expect(names).toContain("checkout_closed");
    vi.unstubAllGlobals();
    resetCheckoutLifecycleForTests();
  });

  it("keeps exit tracking after a failed express confirm so a later close is recorded", async () => {
    resetCheckoutLifecycleForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );
    harness.confirm.mockResolvedValue({ type: "error", error: { message: "Link was declined" } });
    renderSession();
    await clickLink();
    expect(checkoutLifecycleSnapshot().submitted).toBe(false);
    sendCheckoutExit("app-1", { persisted: false, reason: "pagehide" });
    const names = (fetch as ReturnType<typeof vi.fn>).mock.calls.map((call) => {
      const body = JSON.parse(String(call[1]?.body ?? "{}")) as { eventName?: string };
      return body.eventName;
    });
    expect(names).toContain("checkout_closed");
    vi.unstubAllGlobals();
    resetCheckoutLifecycleForTests();
  });
});
