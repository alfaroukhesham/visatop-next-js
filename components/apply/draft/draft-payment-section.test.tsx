/** @vitest-environment jsdom */

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicApplication } from "@/lib/applications/public-application";
import arMessages from "@/messages/customer/ar.json";
import hiMessages from "@/messages/customer/hi.json";
import tlMessages from "@/messages/customer/tl.json";

const i18nHarness = vi.hoisted(() => ({
  overrides: {} as Record<string, string>,
}));

vi.mock("@/components/client/customer-i18n-provider", () => ({
  useCustomerT: () => (key: string) => {
    const overridden = i18nHarness.overrides[key];
    if (overridden) return overridden;
    const map: Record<string, string> = {
      "payment.previous": "Previous",
      "payment.leaveCheckoutTitle": "Cancel this payment?",
      "payment.leaveCheckoutBody":
        "Going back will cancel this payment. Your card won't be charged, and you can pay again after making changes.",
      "payment.completePaymentTitle": "Complete your payment",
      "payment.completeInWidget":
        "Enter your payment details below. Stay on this page until you see confirmation.",
      "payment.leaveCheckoutKeep": "Keep paying",
      "payment.leaveCheckoutConfirm": "Go back and cancel",
      "payment.leaveCheckoutFailed": "We couldn't cancel this payment. Stay on this page and try again.",
      "payment.confirmingLeaveBlocked": "Confirming your payment…",
      "payment.cancelAndReset": "Cancel & Reset",
      "payment.back": "Back",
      "checkout.errors.checkoutInProgress":
        "You already have a payment session open for this application. Choose Cancel & Reset to clear it and pay again.",
      "checkout.errors.failedDot": "Checkout failed.",
      "payment.securePayment": "Secure payment",
      "payment.cancelPayment": "Cancel",
      "payment.editDetails": "Edit details",
      "payment.tryAgain": "Try again",
      "payment.initiatePaymentTitle": "Pay",
      "pay.payNowIncomplete": "Pay now",
      "checkout.errors.termsRequired": "Please agree to VisaTop's Terms of Use before paying.",
      "payment.termsAgree": "I agree to VisaTop's {link}",
      "payment.termsLink": "Terms of Use",
    };
    return map[key] ?? key;
  },
  useCustomerLocale: () => "en",
}));

vi.mock("../fincra-inline-checkout", () => ({
  FincraInlineCheckout: ({
    confirming,
    onLaunchFailedChange,
  }: {
    confirming?: boolean;
    onLaunchFailedChange?: (failed: boolean) => void;
  }) => {
    useEffect(() => {
      onLaunchFailedChange?.(!confirming);
    }, [confirming, onLaunchFailedChange]);
    if (confirming) return null;
    return (
      <>
        <p role="alert">{"The payment window didn't open. Choose Continue payment to try again."}</p>
        <button type="button">Continue to checkout</button>
      </>
    );
  },
}));

vi.mock("../paddle-checkout-button", () => ({
  PaddleCheckoutButton: ({
    describedBy,
    onTermsRejected,
  }: {
    describedBy?: string | null;
    onTermsRejected?: () => void;
  }) => (
    <button type="button" aria-describedby={describedBy ?? undefined} onClick={() => onTermsRejected?.()}>
      Proceed to payment
    </button>
  ),
}));

const stripeHarness = vi.hoisted(() => ({
  expressOptions: null as {
    paymentMethods?: { applePay?: string; googlePay?: string; link?: string };
  } | null,
}));

vi.mock("@stripe/stripe-js", () => ({
  loadStripe: vi.fn(async () => ({})),
}));

vi.mock("@stripe/react-stripe-js/checkout", () => ({
  CheckoutElementsProvider: ({ children }: { children: ReactNode }) => children,
  ExpressCheckoutElement: ({
    options,
  }: {
    options?: { paymentMethods?: { applePay?: string; googlePay?: string; link?: string } };
  }) => {
    stripeHarness.expressOptions = options ?? null;
    return (
      <button type="button" data-testid="stripe-link-element">
        Link
      </button>
    );
  },
  PaymentElement: () => <div data-testid="stripe-card-element" />,
  useCheckoutElements: () => ({ type: "success" as const, checkout: { confirm: vi.fn() } }),
}));

import { CHECKOUT_TERMS_CHECKBOX_ID, CHECKOUT_TERMS_ERROR_ID } from "../checkout-terms-checkbox";
import { DraftPaymentSection } from "./draft-payment-section";
import type { TFincraInlineCheckoutData } from "@/lib/payments/fincra-inline";

const app = {
  paymentStatus: "unpaid",
  checkoutOffer: null,
  applicant: { fullName: "", dateOfBirth: "", passportNumber: "" },
} as PublicApplication;

const checkout = {
  onZiinaEmbedded: vi.fn(),
  onFincraInline: vi.fn(),
  onFincraRedirect: vi.fn(),
  onFincraCompleted: vi.fn(),
  onFincraClosed: vi.fn(),
  onZiinaCompleted: vi.fn(),
  onZiinaFailed: vi.fn(),
  onZiinaCanceled: vi.fn(),
  onOverlayClosed: vi.fn(),
  onSuccess: vi.fn(),
  onStartCheckoutTimer: vi.fn(),
  onError: vi.fn(),
};

const Harness = () => {
  const [termsError, setTermsError] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  return (
    <DraftPaymentSection
      applicationId="app-1"
      app={app}
      paymentReadiness="ready"
      requiredSlotKeys={[]}
      uploadedTypes={[]}
      countdown={null}
      checkoutError={null}
      onDismissCheckoutError={() => undefined}
      onCancelCheckout={() => undefined}
      checkout={checkout}
      embeddedUrl={null}
      fincraInline={null}
      confirming={false}
      sessionLoading={false}
      showPaddleRetry={false}
      termsAccepted={termsAccepted}
      onTermsAcceptedChange={setTermsAccepted}
      termsError={termsError}
      onTermsError={setTermsError}
    />
  );
};

describe("DraftPaymentSection terms error", () => {
  afterEach(() => {
    cleanup();
    stripeHarness.expressOptions = null;
    i18nHarness.overrides = {};
  });

  it("focuses the checkbox, describes the pay button, and re-announces a repeat click", async () => {
    const user = userEvent.setup();
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      writable: true,
      value: scrollIntoView,
    });
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    render(<Harness />);
    const pay = screen.getByRole("button", { name: /proceed to payment/i });
    await user.click(pay);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "center" });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    const checkbox = document.getElementById(CHECKOUT_TERMS_CHECKBOX_ID);
    expect(checkbox).toHaveFocus();
    const firstAlert = screen.getByRole("alert");
    expect(firstAlert).toHaveTextContent(/terms of use/i);
    expect(pay).toHaveAttribute("aria-describedby", CHECKOUT_TERMS_ERROR_ID);
    await user.click(pay);
    expect(screen.getByRole("alert")).not.toBe(firstAlert);
    expect(document.getElementById(CHECKOUT_TERMS_CHECKBOX_ID)).toHaveFocus();
    expect(scrollIntoView).toHaveBeenCalledTimes(2);
    focus.mockRestore();
    delete HTMLElement.prototype.scrollIntoView;
  });

  it("confirms before leaving an open checkout and stays when cancel fails", async () => {
    const user = userEvent.setup();
    const onPrevious = vi.fn();
    const onLeaveCheckout = vi.fn(async () => false);
    render(
      <DraftPaymentSection
        applicationId="app-1"
        app={{ ...app, paymentStatus: "checkout_created" }}
        paymentReadiness="ready"
        requiredSlotKeys={[]}
        uploadedTypes={[]}
        countdown={null}
        checkoutError={null}
        onDismissCheckoutError={() => undefined}
        onCancelCheckout={() => undefined}
        checkout={checkout}
        embeddedUrl={null}
        fincraInline={null}
        confirming={false}
        sessionLoading={false}
        showPaddleRetry={false}
        termsAccepted
        onTermsAcceptedChange={() => undefined}
        termsError={null}
        onTermsError={() => undefined}
        onPrevious={onPrevious}
        onLeaveCheckout={onLeaveCheckout}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPrevious).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "Going back will cancel this payment. Your card won't be charged, and you can pay again after making changes.",
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go back and cancel" }));
    expect(onLeaveCheckout).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't cancel this payment/i);
    expect(onPrevious).not.toHaveBeenCalled();
  });

  it("does not offer leave while the widget success is still confirming", async () => {
    const user = userEvent.setup();
    const onPrevious = vi.fn();
    const onLeaveCheckout = vi.fn(async () => true);
    const props = {
      applicationId: "app-1",
      app: { ...app, paymentStatus: "checkout_created" as const },
      paymentReadiness: "ready" as const,
      requiredSlotKeys: [],
      uploadedTypes: [],
      countdown: null,
      checkoutError: null,
      onDismissCheckoutError: () => undefined,
      onCancelCheckout: () => undefined,
      checkout,
      embeddedUrl: "https://pay.example/checkout",
      fincraInline: null,
      sessionLoading: false,
      showPaddleRetry: false,
      termsAccepted: true,
      onTermsAcceptedChange: () => undefined,
      termsError: null,
      onTermsError: () => undefined,
      onPrevious,
      onLeaveCheckout,
    };
    const view = render(<DraftPaymentSection {...props} confirming={false} />);

    await user.click(screen.getByRole("button", { name: "Previous" }));
    const confirm = screen.getByRole("button", { name: "Go back and cancel" });
    view.rerender(<DraftPaymentSection {...props} confirming />);
    const previous = screen.getByRole("button", { name: "Previous", hidden: true });
    expect(previous).toBeDisabled();
    expect(previous).toHaveAttribute("aria-disabled", "true");
    expect(previous).toHaveAttribute("title", "Confirming your payment…");
    const confirmingStatus = screen.getByText("Confirming your payment…");
    expect(confirmingStatus).toHaveAttribute("role", "status");
    expect(confirmingStatus).toHaveAttribute("aria-live", "polite");
    expect(confirmingStatus.closest(".border-primary")).toContainElement(confirmingStatus);
    expect(previous.parentElement).not.toContainElement(confirmingStatus);
    expect(screen.queryByText(/with our servers/i)).not.toBeInTheDocument();
    expect(screen.queryByText("checkout.confirmingWithServers")).not.toBeInTheDocument();
    const reset = screen.getByRole("button", { name: "Cancel & Reset", hidden: true });
    expect(reset).toBeDisabled();
    expect(reset).toHaveAttribute("aria-disabled", "true");
    expect(reset).toHaveAttribute("title", "Confirming your payment…");
    expect(confirm).toBeDisabled();
    await user.click(confirm);
    expect(onLeaveCheckout).not.toHaveBeenCalled();
    expect(onPrevious).not.toHaveBeenCalled();
  });

  it("hides the payment-window error and ignores cancel while confirming", async () => {
    const user = userEvent.setup();
    const onCancelCheckout = vi.fn();
    const props = {
      applicationId: "app-1",
      app: { ...app, paymentStatus: "checkout_created" as const },
      paymentReadiness: "ready" as const,
      requiredSlotKeys: [],
      uploadedTypes: [],
      countdown: null,
      checkoutError: null,
      onDismissCheckoutError: () => undefined,
      onCancelCheckout,
      checkout,
      embeddedUrl: null,
      fincraInline: { reference: "pay_1" } as TFincraInlineCheckoutData,
      sessionLoading: false,
      showPaddleRetry: false,
      termsAccepted: true,
      onTermsAcceptedChange: () => undefined,
      termsError: null,
      onTermsError: () => undefined,
      onPrevious: () => undefined,
    };
    const view = render(<DraftPaymentSection {...props} confirming={false} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/didn't open/i);
    view.rerender(<DraftPaymentSection {...props} confirming />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/didn't open/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Confirming your payment…");
    const reset = screen.getByRole("button", { name: "Cancel & Reset" });
    expect(reset).toBeDisabled();
    expect(reset).toHaveAttribute("aria-disabled", "true");
    await user.click(reset);
    expect(onCancelCheckout).not.toHaveBeenCalled();
  });

  it("hides the payment-details line when the Fincra window fails to open", async () => {
    render(
      <DraftPaymentSection
        applicationId="app-1"
        app={{ ...app, paymentStatus: "checkout_created" }}
        paymentReadiness="ready"
        requiredSlotKeys={[]}
        uploadedTypes={[]}
        countdown={null}
        checkoutError={null}
        onDismissCheckoutError={() => undefined}
        onCancelCheckout={() => undefined}
        checkout={checkout}
        embeddedUrl={null}
        fincraInline={{ reference: "pay_1" } as TFincraInlineCheckoutData}
        confirming={false}
        sessionLoading={false}
        showPaddleRetry={false}
        termsAccepted
        onTermsAcceptedChange={() => undefined}
        termsError={null}
        onTermsError={() => undefined}
      />,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(/didn't open/i);
    expect(screen.getByRole("heading", { name: "Complete your payment" })).toBeInTheDocument();
    expect(screen.queryByText(/Enter your payment details below/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue to checkout" })).toBeEnabled();
    const reset = screen.getByRole("button", { name: "Cancel & Reset" });
    expect(reset).toHaveClass("justify-start", "min-h-11", "self-start", "px-0");
    expect(reset.parentElement).toHaveClass("justify-start");
  });

  it("keeps a closed Fincra checkout on the summary and returns there after Cancel", async () => {
    const user = userEvent.setup();
    const onTryFincraAgain = vi.fn();
    const onEditFincraDetails = vi.fn();
    const onFincraClosed = vi.fn();
    const props = {
      applicationId: "app-1",
      app: { ...app, paymentStatus: "checkout_created" as const },
      paymentReadiness: "ready" as const,
      requiredSlotKeys: [],
      uploadedTypes: [],
      countdown: null,
      checkoutError: null,
      onDismissCheckoutError: () => undefined,
      onCancelCheckout: () => undefined,
      checkout: { ...checkout, onFincraClosed },
      embeddedUrl: null,
      fincraInline: { reference: "pay_1" } as TFincraInlineCheckoutData,
      fincraFrameOpen: false,
      onEditFincraDetails,
      onTryFincraAgain,
      confirming: false,
      sessionLoading: false,
      showPaddleRetry: false,
      termsAccepted: true,
      onTermsAcceptedChange: () => undefined,
      termsError: null,
      onTermsError: () => undefined,
    };
    const view = render(<DraftPaymentSection {...props} />);

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByTestId("fincra-frame")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit details" }));
    expect(onEditFincraDetails).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onTryFincraAgain).toHaveBeenCalledTimes(1);

    view.rerender(<DraftPaymentSection {...props} fincraFrameOpen />);
    expect(screen.getByText("Secure payment")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onFincraClosed).toHaveBeenCalledTimes(1);

    view.rerender(<DraftPaymentSection {...props} fincraFrameOpen={false} />);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit details" })).toBeInTheDocument();
    expect(screen.queryByText("Secure payment")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows Link from Express Checkout after terms, before the provider is locked", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          data: { provider: "stripe", clientSecret: "cs_test", publishableKey: "pk_test" },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const SessionHarness = () => {
      const [termsAccepted, setTermsAccepted] = useState(false);
      const [stripeSession, setStripeSession] = useState<{ clientSecret: string; publishableKey: string } | null>(
        null,
      );
      const [stripeHold, setStripeHold] = useState<{ currency: string } | null>(null);
      return (
        <DraftPaymentSection
          applicationId="app-1"
          app={{
            ...app,
            paymentStatus: "unpaid",
            paymentChoices: [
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
            ],
          }}
          paymentReadiness="ready"
          requiredSlotKeys={[]}
          uploadedTypes={[]}
          countdown={null}
          checkoutError={null}
          onDismissCheckoutError={() => undefined}
          onCancelCheckout={() => undefined}
          checkout={{
            ...checkout,
            onStripeSession: (session) => {
              setStripeSession({ clientSecret: session.clientSecret, publishableKey: session.publishableKey });
              setStripeHold({ currency: session.currency });
            },
          }}
          embeddedUrl={null}
          fincraInline={null}
          confirming={false}
          sessionLoading={false}
          showPaddleRetry={false}
          termsAccepted={termsAccepted}
          onTermsAcceptedChange={setTermsAccepted}
          termsError={null}
          onTermsError={() => undefined}
          stripeSession={stripeSession}
          stripeHold={stripeHold}
        />
      );
    };
    render(<SessionHarness />);
    expect(document.querySelector("#draft-payment-section [data-whatsapp-inline] a")).toHaveAttribute(
      "href",
      expect.stringContaining("wa.me"),
    );
    expect(screen.queryByTestId("stripe-link-element")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole("checkbox"));
    expect(await screen.findByTestId("stripe-link-element")).toHaveTextContent("Link");
    expect(screen.getByTestId("stripe-express-checkout")).toContainElement(screen.getByTestId("stripe-link-element"));
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "true");
    expect(screen.getByTestId("payment-paying-in").textContent).toMatch(/2,500\.00|payment\.payingIn/);
    const stripeCall = fetchMock.mock.calls.find((call) => {
      const body = JSON.parse(String((call[1] as RequestInit | undefined)?.body ?? "{}")) as {
        paymentProvider?: string;
      };
      return body.paymentProvider === "stripe";
    });
    expect(stripeCall).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: /payment\.ziinaOption/ }));
    expect(screen.getByRole("radio", { name: /payment\.ziinaOption/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /payment\.stripeOption/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByTestId("stripe-link-element")).toBeInTheDocument();
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "false");
    expect(screen.getByTestId("payment-paying-in").textContent).toMatch(/180\.00|payment\.payingIn/);
    vi.unstubAllGlobals();
  });

  it("starts the Stripe session on load when terms are already accepted", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          data: { provider: "stripe", clientSecret: "cs_test", publishableKey: "pk_test" },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <DraftPaymentSection
        applicationId="app-1"
        app={{
          ...app,
          paymentStatus: "unpaid",
          paymentChoices: [
            {
              provider: "stripe",
              isDefault: true,
              defaultCurrency: "NGN",
              currencies: [{ code: "NGN", amountMinor: "250000" }],
            },
          ],
        }}
        paymentReadiness="ready"
        requiredSlotKeys={[]}
        uploadedTypes={[]}
        countdown={null}
        checkoutError={null}
        onDismissCheckoutError={() => undefined}
        onCancelCheckout={() => undefined}
        checkout={checkout}
        embeddedUrl={null}
        fincraInline={null}
        confirming={false}
        sessionLoading={false}
        showPaddleRetry={false}
        termsAccepted
        onTermsAcceptedChange={() => undefined}
        termsError={null}
        onTermsError={() => undefined}
      />,
    );
    expect(screen.getByRole("checkbox")).toBeChecked();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit | undefined)?.body ?? "{}")) as {
      paymentProvider?: string;
      termsAccepted?: boolean;
    };
    expect(body).toMatchObject({ paymentProvider: "stripe", termsAccepted: true });
    vi.unstubAllGlobals();
  });

  it("retries a failed Stripe session from Place order without reloading", async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    let attempts = 0;
    const fetchMock = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) {
        return new Response(JSON.stringify({ ok: false, error: { message: "Stripe is unavailable" } }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({
          ok: true,
          data: { provider: "stripe", clientSecret: "cs_retry", publishableKey: "pk_retry" },
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <DraftPaymentSection
        applicationId="app-1"
        app={{
          ...app,
          paymentStatus: "unpaid",
          paymentChoices: [
            {
              provider: "stripe",
              isDefault: true,
              defaultCurrency: "NGN",
              currencies: [{ code: "NGN", amountMinor: "250000" }],
            },
          ],
        }}
        paymentReadiness="ready"
        requiredSlotKeys={[]}
        uploadedTypes={[]}
        countdown={null}
        checkoutError={null}
        onDismissCheckoutError={() => undefined}
        onCancelCheckout={() => undefined}
        checkout={{ ...checkout, onError }}
        embeddedUrl={null}
        fincraInline={null}
        confirming={false}
        sessionLoading={false}
        showPaddleRetry={false}
        termsAccepted
        onTermsAcceptedChange={() => undefined}
        termsError={null}
        onTermsError={() => undefined}
      />,
    );
    await waitFor(() => {
      expect(onError).toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "payment.placeOrder" })).toBeEnabled();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const place = screen.getByRole("button", { name: "payment.placeOrder" });
    await user.click(place);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const retry = JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit | undefined)?.body ?? "{}")) as {
      paymentProvider?: string;
      termsAccepted?: boolean;
    };
    expect(retry).toMatchObject({ paymentProvider: "stripe", termsAccepted: true });
    vi.unstubAllGlobals();
  });

  it("cancels the open Stripe session before Place order starts Ziina", async () => {
    const user = userEvent.setup();
    const onLeaveCheckout = vi.fn(async () => true);
    const onZiinaEmbedded = vi.fn();
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          data: { provider: "ziina", embeddedUrl: "https://pay.ziina.com/embed/abc" },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <DraftPaymentSection
        applicationId="app-1"
        app={{
          ...app,
          paymentStatus: "unpaid",
          paymentChoices: [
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
          ],
        }}
        paymentReadiness="ready"
        requiredSlotKeys={[]}
        uploadedTypes={[]}
        countdown={null}
        checkoutError={null}
        onDismissCheckoutError={() => undefined}
        onCancelCheckout={() => undefined}
        checkout={{ ...checkout, onZiinaEmbedded }}
        embeddedUrl={null}
        fincraInline={null}
        confirming={false}
        sessionLoading={false}
        showPaddleRetry={false}
        termsAccepted
        onTermsAcceptedChange={() => undefined}
        termsError={null}
        onTermsError={() => undefined}
        onLeaveCheckout={onLeaveCheckout}
        stripeSession={{ clientSecret: "cs_test", publishableKey: "pk_test" }}
        stripeHold={{ currency: "NGN" }}
      />,
    );
    expect(screen.getByTestId("stripe-link-element")).toBeInTheDocument();
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "true");
    await user.click(screen.getByRole("radio", { name: /payment\.ziinaOption/ }));
    expect(screen.getByTestId("payment-express-checkout")).toHaveAttribute("data-link-can-charge", "false");
    expect(screen.getByTestId("payment-paying-in").textContent).toMatch(/180\.00|payment\.payingIn/);
    await user.click(screen.getByRole("button", { name: "payment.placeOrder" }));
    await waitFor(() => expect(onZiinaEmbedded).toHaveBeenCalledWith("https://pay.ziina.com/embed/abc"));
    expect(onLeaveCheckout).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String((fetchMock.mock.calls[0]?.[1] as RequestInit | undefined)?.body ?? "{}")) as {
      paymentProvider?: string;
      paymentCurrency?: string;
    };
    expect(body).toMatchObject({ paymentProvider: "ziina", paymentCurrency: "USD", termsAccepted: true });
    expect(onLeaveCheckout.mock.invocationCallOrder[0]).toBeLessThan(fetchMock.mock.invocationCallOrder[0] ?? 0);
    vi.unstubAllGlobals();
  });

  it.each([
    {
      radio: "payment.applePayOption",
      row: "payment-choice-apple-pay",
      paymentMethods: { applePay: "always", googlePay: "never", link: "never" },
    },
    {
      radio: "payment.googlePayOption",
      row: "payment-choice-google-pay",
      paymentMethods: { applePay: "never", googlePay: "always", link: "never" },
    },
  ])("keeps $radio selected when the Stripe session appears", async ({ radio, row, paymentMethods }) => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          data: { provider: "stripe", clientSecret: "cs_test", publishableKey: "pk_test" },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const SessionHarness = () => {
      const [termsAccepted, setTermsAccepted] = useState(false);
      const [stripeSession, setStripeSession] = useState<{ clientSecret: string; publishableKey: string } | null>(
        null,
      );
      const [stripeHold, setStripeHold] = useState<{ currency: string } | null>(null);
      return (
        <DraftPaymentSection
          applicationId="app-1"
          app={{
            ...app,
            paymentStatus: "unpaid",
            paymentChoices: [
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
                currencies: [{ code: "USD", amountMinor: "18000" }],
              },
            ],
          }}
          paymentReadiness="ready"
          requiredSlotKeys={[]}
          uploadedTypes={[]}
          countdown={null}
          checkoutError={null}
          onDismissCheckoutError={() => undefined}
          onCancelCheckout={() => undefined}
          checkout={{
            ...checkout,
            onStripeSession: (session) => {
              setStripeSession({ clientSecret: session.clientSecret, publishableKey: session.publishableKey });
              setStripeHold({ currency: session.currency });
            },
          }}
          embeddedUrl={null}
          fincraInline={null}
          confirming={false}
          sessionLoading={false}
          showPaddleRetry={false}
          termsAccepted={termsAccepted}
          onTermsAcceptedChange={setTermsAccepted}
          termsError={null}
          onTermsError={() => undefined}
          stripeSession={stripeSession}
          stripeHold={stripeHold}
        />
      );
    };
    render(<SessionHarness />);
    expect(screen.getByText("payment.stripeFormPending")).toBeInTheDocument();
    const ziina = screen.getByTestId("payment-choice-ziina");
    const apple = screen.getByTestId("payment-choice-apple-pay");
    const google = screen.getByTestId("payment-choice-google-pay");
    expect(ziina.compareDocumentPosition(apple) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(apple.compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId("stripe-link-element")).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: radio }));
    expect(screen.getByRole("button", { name: "payment.placeOrder" })).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox"));
    const walletRow = await screen.findByTestId(row);
    expect(walletRow).toContainElement(await screen.findByTestId("stripe-link-element"));
    expect(stripeHarness.expressOptions?.paymentMethods).toEqual(paymentMethods);
    expect(screen.queryByRole("button", { name: "payment.placeOrder" })).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("returns to Credit/Debit Cards and Place order when Express Checkout loses its session", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ ok: false, error: { message: "Stripe is unavailable" } }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const SessionHarness = () => {
      const [stripeSession, setStripeSession] = useState<{ clientSecret: string; publishableKey: string } | null>({
        clientSecret: "cs_test",
        publishableKey: "pk_test",
      });
      const [stripeHold, setStripeHold] = useState<{ currency: string } | null>({ currency: "NGN" });
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setStripeSession(null);
              setStripeHold(null);
            }}
          >
            Clear session
          </button>
          <DraftPaymentSection
            applicationId="app-1"
            app={{
              ...app,
              paymentStatus: "unpaid",
              paymentChoices: [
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
                  currencies: [{ code: "USD", amountMinor: "18000" }],
                },
              ],
            }}
            paymentReadiness="ready"
            requiredSlotKeys={[]}
            uploadedTypes={[]}
            countdown={null}
            checkoutError={null}
            onDismissCheckoutError={() => undefined}
            onCancelCheckout={() => undefined}
            checkout={checkout}
            embeddedUrl={null}
            fincraInline={null}
            confirming={false}
            sessionLoading={false}
            showPaddleRetry={false}
            termsAccepted
            onTermsAcceptedChange={() => undefined}
            termsError={null}
            onTermsError={() => undefined}
            stripeSession={stripeSession}
            stripeHold={stripeHold}
          />
        </>
      );
    };
    render(<SessionHarness />);
    expect(screen.getByTestId("payment-express-checkout")).toContainElement(screen.getByTestId("stripe-link-element"));
    await user.click(screen.getByRole("button", { name: "payment.expressCheckout" }));
    expect(screen.getByRole("button", { name: "payment.expressCheckout" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("radio", { name: /payment\.stripeOption/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByRole("button", { name: "payment.placeOrder" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear session" }));
    const card = await screen.findByRole("radio", { name: /payment\.stripeOption/ });
    expect(card).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("payment.stripeFormPending")).toBeInTheDocument();
    expect(screen.queryByTestId("payment-express-box")).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "payment.placeOrder" })).toBeEnabled();
    vi.unstubAllGlobals();
  });

  const choiceApp = {
    ...app,
    paymentStatus: "unpaid" as const,
    paymentChoices: [
      {
        provider: "stripe" as const,
        isDefault: true,
        defaultCurrency: "NGN",
        currencies: [{ code: "NGN", amountMinor: "36213900" }],
      },
      {
        provider: "ziina" as const,
        isDefault: false,
        defaultCurrency: "USD",
        currencies: [{ code: "USD", amountMinor: "18000" }],
      },
    ],
  };

  it("clears a blocking session and opens the Stripe form after checkout is cancelled", async () => {
    const onError = vi.fn();
    const onLeaveCheckout = vi.fn(async () => true);
    let attempts = 0;
    const fetchMock = vi.fn(async () => {
      attempts += 1;
      if (attempts === 1) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: "CONFLICT",
              message: "Checkout cannot be started for this application",
              details: { reason: "checkout_in_progress" },
            },
          }),
          { status: 409 },
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          data: { provider: "stripe", clientSecret: "cs_after_cancel", publishableKey: "pk_test" },
        }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const SessionHarness = () => {
      const [stripeSession, setStripeSession] = useState<{ clientSecret: string; publishableKey: string } | null>(
        null,
      );
      const [checkoutError, setCheckoutError] = useState<string | null>(null);
      return (
        <DraftPaymentSection
          applicationId="app-1"
          app={choiceApp}
          paymentReadiness="ready"
          requiredSlotKeys={[]}
          uploadedTypes={[]}
          countdown={null}
          checkoutError={checkoutError}
          onDismissCheckoutError={() => setCheckoutError(null)}
          onCancelCheckout={() => undefined}
          checkout={{
            ...checkout,
            onError: (message) => {
              onError(message);
              setCheckoutError(message);
            },
            onStripeSession: (session) => {
              setCheckoutError(null);
              setStripeSession({ clientSecret: session.clientSecret, publishableKey: session.publishableKey });
            },
          }}
          embeddedUrl={null}
          fincraInline={null}
          confirming={false}
          sessionLoading={false}
          showPaddleRetry={false}
          termsAccepted
          onTermsAcceptedChange={() => undefined}
          termsError={null}
          onTermsError={() => undefined}
          onLeaveCheckout={onLeaveCheckout}
          stripeSession={stripeSession}
        />
      );
    };
    render(<SessionHarness />);
    expect(await screen.findByTestId("stripe-link-element")).toBeInTheDocument();
    expect(onLeaveCheckout).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onError).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Cancel & Reset" })).not.toBeInTheDocument();
    expect(screen.queryByText(/form below/i)).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("shows Cancel & Reset when a cancelled checkout still blocks payment", async () => {
    const user = userEvent.setup();
    const onCancelCheckout = vi.fn();
    const onLeaveCheckout = vi.fn(async () => false);
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: "CONFLICT",
              message: "Checkout cannot be started for this application",
              details: { reason: "checkout_in_progress" },
            },
          }),
          { status: 409 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const BlockedHarness = () => {
      const [checkoutError, setCheckoutError] = useState<string | null>(null);
      return (
        <DraftPaymentSection
          applicationId="app-1"
          app={choiceApp}
          paymentReadiness="ready"
          requiredSlotKeys={[]}
          uploadedTypes={[]}
          countdown={null}
          checkoutError={checkoutError}
          onDismissCheckoutError={() => setCheckoutError(null)}
          onCancelCheckout={onCancelCheckout}
          checkout={{
            ...checkout,
            onError: setCheckoutError,
          }}
          embeddedUrl={null}
          fincraInline={null}
          confirming={false}
          sessionLoading={false}
          showPaddleRetry={false}
          termsAccepted
          onTermsAcceptedChange={() => undefined}
          termsError={null}
          onTermsError={() => undefined}
          onLeaveCheckout={onLeaveCheckout}
        />
      );
    };
    render(<BlockedHarness />);
    const reset = await screen.findByRole("button", { name: "Cancel & Reset" });
    expect(screen.getByRole("alert")).toHaveTextContent("Cancel & Reset");
    expect(screen.getByRole("alert")).not.toHaveTextContent(/form below/i);
    expect(screen.getByText("payment.stripeFormPending")).toBeInTheDocument();
    await user.click(reset);
    expect(onCancelCheckout).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("cancels a blocked open session before Previous leaves", async () => {
    const user = userEvent.setup();
    const onPrevious = vi.fn();
    let released = false;
    const onLeaveCheckout = vi.fn(async () => released);
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: "CONFLICT",
              message: "Checkout cannot be started for this application",
              details: { reason: "checkout_in_progress" },
            },
          }),
          { status: 409 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <DraftPaymentSection
        applicationId="app-1"
        app={choiceApp}
        paymentReadiness="ready"
        requiredSlotKeys={[]}
        uploadedTypes={[]}
        countdown={null}
        checkoutError={null}
        onDismissCheckoutError={() => undefined}
        onCancelCheckout={() => undefined}
        checkout={checkout}
        embeddedUrl={null}
        fincraInline={null}
        confirming={false}
        sessionLoading={false}
        showPaddleRetry={false}
        termsAccepted
        onTermsAcceptedChange={() => undefined}
        termsError={null}
        onTermsError={() => undefined}
        onPrevious={onPrevious}
        onLeaveCheckout={onLeaveCheckout}
      />,
    );
    expect(await screen.findByRole("button", { name: "Cancel & Reset" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Previous" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    const leavesBefore = onLeaveCheckout.mock.calls.length;
    expect(leavesBefore).toBeGreaterThan(0);
    released = true;
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPrevious).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Cancel this payment?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go back and cancel" }));
    expect(onLeaveCheckout).toHaveBeenCalledTimes(leavesBefore + 1);
    expect(onPrevious).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("stays on the payment page when cancelling a blocked session fails", async () => {
    const user = userEvent.setup();
    const onPrevious = vi.fn();
    const onLeaveCheckout = vi.fn(async () => false);
    render(
      <DraftPaymentSection
        applicationId="app-1"
        app={choiceApp}
        paymentReadiness="ready"
        requiredSlotKeys={[]}
        uploadedTypes={[]}
        countdown={null}
        checkoutError="You already have a payment session open for this application. Choose Cancel & Reset to clear it and pay again."
        onDismissCheckoutError={() => undefined}
        onCancelCheckout={() => undefined}
        checkout={checkout}
        embeddedUrl={null}
        fincraInline={null}
        confirming={false}
        sessionLoading={false}
        showPaddleRetry={false}
        termsAccepted
        onTermsAcceptedChange={() => undefined}
        termsError={null}
        onTermsError={() => undefined}
        payBlocked
        onPrevious={onPrevious}
        onLeaveCheckout={onLeaveCheckout}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Cancel & Reset");
    expect(screen.getAllByRole("button", { name: "Previous" })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPrevious).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Go back and cancel" }));
    expect(onLeaveCheckout).toHaveBeenCalledTimes(1);
    expect(onPrevious).not.toHaveBeenCalled();
    expect(await screen.findByText(/couldn't cancel this payment/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous", hidden: true })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  const renderClosedUnpaidCheckout = (checkoutError: string, leaveOk = true) => {
    const onPrevious = vi.fn();
    const onLeaveCheckout = vi.fn(async () => leaveOk);
    render(
      <DraftPaymentSection
        applicationId="app-1"
        app={choiceApp}
        paymentReadiness="ready"
        requiredSlotKeys={[]}
        uploadedTypes={[]}
        countdown={null}
        checkoutError={checkoutError}
        onDismissCheckoutError={() => undefined}
        onCancelCheckout={() => undefined}
        checkout={checkout}
        embeddedUrl={null}
        fincraInline={null}
        confirming={false}
        sessionLoading={false}
        showPaddleRetry={false}
        termsAccepted
        onTermsAcceptedChange={() => undefined}
        termsError={null}
        onTermsError={() => undefined}
        payBlocked
        onPrevious={onPrevious}
        onLeaveCheckout={onLeaveCheckout}
      />,
    );
    return { onPrevious, onLeaveCheckout };
  };

  const useCheckoutCopy = (messages: {
    payment: { cancelAndReset: string };
    checkout: { errors: { checkoutInProgress: string } };
  }) => {
    i18nHarness.overrides = {
      "payment.cancelAndReset": messages.payment.cancelAndReset,
      "checkout.errors.checkoutInProgress": messages.checkout.errors.checkoutInProgress,
    };
  };

  it("cancels an Arabic blocked checkout alert before Previous leaves", async () => {
    useCheckoutCopy(arMessages);
    const user = userEvent.setup();
    const { onPrevious, onLeaveCheckout } = renderClosedUnpaidCheckout(
      arMessages.checkout.errors.checkoutInProgress,
    );
    expect(screen.getAllByRole("button", { name: "Previous" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPrevious).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Cancel this payment?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go back and cancel" }));
    expect(onLeaveCheckout).toHaveBeenCalledTimes(1);
    expect(onPrevious).toHaveBeenCalledTimes(1);
  });

  it("stays on the payment page when cancelling an Arabic blocked checkout alert fails", async () => {
    useCheckoutCopy(arMessages);
    const user = userEvent.setup();
    const { onPrevious, onLeaveCheckout } = renderClosedUnpaidCheckout(
      arMessages.checkout.errors.checkoutInProgress,
      false,
    );
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPrevious).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Go back and cancel" }));
    expect(onLeaveCheckout).toHaveBeenCalledTimes(1);
    expect(onPrevious).not.toHaveBeenCalled();
    expect(await screen.findByText(/couldn't cancel this payment/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous", hidden: true })).toBeInTheDocument();
  });

  it.each([
    {
      label: "Arabic paymentNotCompleted",
      messages: arMessages,
      checkoutError: arMessages.checkout.errors.paymentNotCompleted,
    },
    {
      label: "Hindi sessionUnavailable",
      messages: hiMessages,
      checkoutError: hiMessages.checkout.errors.sessionUnavailable,
    },
    {
      label: "Tagalog sessionUnavailable",
      messages: tlMessages,
      checkoutError: tlMessages.checkout.errors.sessionUnavailable,
    },
  ])(
    "leaves directly from an unpaid $label error that only contains the reset label",
    async ({ messages, checkoutError }) => {
      expect(checkoutError.includes(messages.payment.cancelAndReset)).toBe(true);
      expect(checkoutError).not.toBe(messages.checkout.errors.checkoutInProgress);
      useCheckoutCopy(messages);
      const user = userEvent.setup();
      const { onPrevious, onLeaveCheckout } = renderClosedUnpaidCheckout(checkoutError);
      expect(screen.getAllByRole("button", { name: "Previous" })).toHaveLength(1);
      expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Previous" }));
      expect(screen.queryByRole("heading", { name: "Cancel this payment?" })).not.toBeInTheDocument();
      expect(onLeaveCheckout).not.toHaveBeenCalled();
      expect(onPrevious).toHaveBeenCalledTimes(1);
    },
  );

  const renderResetThenPrevious = ({
    checkoutError,
    checkoutState,
    onCancelCheckout,
    onLeaveCheckout,
    onPrevious,
  }: {
    checkoutError: string;
    checkoutState: string;
    onCancelCheckout: () => Promise<boolean>;
    onLeaveCheckout: () => Promise<boolean>;
    onPrevious: () => void;
  }) => {
    render(
      <DraftPaymentSection
        applicationId="app-1"
        app={{ ...choiceApp, checkoutState }}
        paymentReadiness="ready"
        requiredSlotKeys={[]}
        uploadedTypes={[]}
        countdown={null}
        checkoutError={checkoutError}
        onDismissCheckoutError={() => undefined}
        onCancelCheckout={onCancelCheckout}
        checkout={checkout}
        embeddedUrl={null}
        fincraInline={null}
        confirming={false}
        sessionLoading={false}
        showPaddleRetry={false}
        termsAccepted
        onTermsAcceptedChange={() => undefined}
        termsError={null}
        onTermsError={() => undefined}
        payBlocked
        onPrevious={onPrevious}
        onLeaveCheckout={onLeaveCheckout}
      />,
    );
  };

  it.each([
    {
      label: "Arabic paymentNotCompleted",
      messages: arMessages,
      checkoutError: arMessages.checkout.errors.paymentNotCompleted,
    },
    {
      label: "Hindi sessionUnavailable",
      messages: hiMessages,
      checkoutError: hiMessages.checkout.errors.sessionUnavailable,
    },
    {
      label: "Tagalog sessionUnavailable",
      messages: tlMessages,
      checkoutError: tlMessages.checkout.errors.sessionUnavailable,
    },
  ])(
    "lets Previous leave after Cancel & Reset finds nothing pending for an unpaid $label error",
    async ({ messages, checkoutError }) => {
      expect(checkoutError.includes(messages.payment.cancelAndReset)).toBe(true);
      expect(checkoutError).not.toBe(messages.checkout.errors.checkoutInProgress);
      useCheckoutCopy(messages);
      const user = userEvent.setup();
      const onPrevious = vi.fn();
      const onLeaveCheckout = vi.fn(async () => false);
      let finishCancel: (released: boolean) => void = () => undefined;
      const cancelPending = new Promise<boolean>((resolve) => {
        finishCancel = resolve;
      });
      const onCancelCheckout = vi.fn(() => cancelPending);
      renderResetThenPrevious({
        checkoutError,
        checkoutState: "none",
        onCancelCheckout,
        onLeaveCheckout,
        onPrevious,
      });
      expect(screen.getAllByRole("button", { name: "Previous" })).toHaveLength(1);
      expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: messages.payment.cancelAndReset }));
      expect(onCancelCheckout).toHaveBeenCalledTimes(1);
      finishCancel(false);
      await act(async () => {
        await cancelPending;
      });
      await user.click(screen.getByRole("button", { name: "Previous" }));
      expect(screen.queryByRole("heading", { name: "Cancel this payment?" })).not.toBeInTheDocument();
      expect(onLeaveCheckout).not.toHaveBeenCalled();
      expect(onPrevious).toHaveBeenCalledTimes(1);
    },
  );

  it("stays on the payment page when Cancel & Reset fails while a checkout is still pending", async () => {
    useCheckoutCopy(arMessages);
    const user = userEvent.setup();
    const onPrevious = vi.fn();
    const onLeaveCheckout = vi.fn(async () => false);
    let finishCancel: (released: boolean) => void = () => undefined;
    const cancelPending = new Promise<boolean>((resolve) => {
      finishCancel = resolve;
    });
    renderResetThenPrevious({
      checkoutError: arMessages.checkout.errors.paymentNotCompleted,
      checkoutState: "pending",
      onCancelCheckout: () => cancelPending,
      onLeaveCheckout,
      onPrevious,
    });
    expect(screen.getAllByRole("button", { name: "Previous" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: arMessages.payment.cancelAndReset }));
    finishCancel(false);
    await act(async () => {
      await cancelPending;
    });
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPrevious).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Cancel this payment?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go back and cancel" }));
    expect(onLeaveCheckout).toHaveBeenCalledTimes(1);
    expect(onPrevious).not.toHaveBeenCalled();
    expect(await screen.findByText(/couldn't cancel this payment/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous", hidden: true })).toBeInTheDocument();
  });

  it("keeps Cancel & Reset visible when cancelling the open session fails", async () => {
    const user = userEvent.setup();
    let finishCancel: (released: boolean) => void = () => undefined;
    const cancelPending = new Promise<boolean>((resolve) => {
      finishCancel = resolve;
    });
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: false,
            error: {
              code: "CONFLICT",
              message: "Checkout cannot be started for this application",
              details: { reason: "checkout_in_progress" },
            },
          }),
          { status: 409 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const expectButtonWhileAlertNamesIt = () => {
      const alert = screen.queryByRole("alert");
      if (alert?.textContent?.includes("Cancel & Reset")) {
        expect(screen.getByRole("button", { name: "Cancel & Reset" })).toBeInTheDocument();
      }
    };
    const FailureHarness = () => {
      const [checkoutError, setCheckoutError] = useState<string | null>(null);
      const [cancelLocked, setCancelLocked] = useState(false);
      return (
        <DraftPaymentSection
          applicationId="app-1"
          app={choiceApp}
          paymentReadiness="ready"
          requiredSlotKeys={[]}
          uploadedTypes={[]}
          countdown={null}
          checkoutError={checkoutError}
          onDismissCheckoutError={() => setCheckoutError(null)}
          onCancelCheckout={() => {
            setCancelLocked(true);
            return cancelPending.then((released) => {
              setCancelLocked(false);
              return released;
            });
          }}
          checkout={{
            ...checkout,
            onError: setCheckoutError,
          }}
          embeddedUrl={null}
          fincraInline={null}
          confirming={false}
          sessionLoading={false}
          showPaddleRetry={false}
          termsAccepted
          onTermsAcceptedChange={() => undefined}
          termsError={null}
          onTermsError={() => undefined}
          cancelLocked={cancelLocked}
          onLeaveCheckout={async () => false}
        />
      );
    };
    render(<FailureHarness />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Cancel & Reset");
    expectButtonWhileAlertNamesIt();
    await user.click(screen.getByRole("button", { name: "Cancel & Reset" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Cancel & Reset");
    expect(screen.getByRole("button", { name: "Cancel & Reset" })).toBeDisabled();
    expectButtonWhileAlertNamesIt();
    finishCancel(false);
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel & Reset" })).toBeEnabled());
    expect(screen.getByRole("alert")).toHaveTextContent("Cancel & Reset");
    expectButtonWhileAlertNamesIt();
    vi.unstubAllGlobals();
  });

  it("starts a new Stripe session after Cancel & Reset clears the previous one", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: true,
            data: { provider: "stripe", clientSecret: "cs_fresh", publishableKey: "pk_test" },
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const RestartHarness = () => {
      const [cancelLocked, setCancelLocked] = useState(false);
      const [stripeSession, setStripeSession] = useState<{ clientSecret: string; publishableKey: string } | null>(
        null,
      );
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setStripeSession(null);
              setCancelLocked(true);
            }}
          >
            Start cancel
          </button>
          <button type="button" onClick={() => setCancelLocked(false)}>
            Finish cancel
          </button>
          <DraftPaymentSection
            applicationId="app-1"
            app={choiceApp}
            paymentReadiness="ready"
            requiredSlotKeys={[]}
            uploadedTypes={[]}
            countdown={null}
            checkoutError={null}
            onDismissCheckoutError={() => undefined}
            onCancelCheckout={() => undefined}
            checkout={{
              ...checkout,
              onStripeSession: (session) =>
                setStripeSession({ clientSecret: session.clientSecret, publishableKey: session.publishableKey }),
            }}
            embeddedUrl={null}
            fincraInline={null}
            confirming={false}
            sessionLoading={false}
            showPaddleRetry={false}
            termsAccepted
            onTermsAcceptedChange={() => undefined}
            termsError={null}
            onTermsError={() => undefined}
            cancelLocked={cancelLocked}
            stripeSession={stripeSession}
          />
        </>
      );
    };
    render(<RestartHarness />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByTestId("stripe-link-element")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start cancel" }));
    await user.click(screen.getByRole("button", { name: "Finish cancel" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId("stripe-link-element")).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("keeps one confirmed back control while Ziina checkout is open", async () => {
    const user = userEvent.setup();
    const onPrevious = vi.fn();
    render(
      <DraftPaymentSection
        applicationId="app-1"
        app={{ ...choiceApp, paymentStatus: "checkout_created" }}
        paymentReadiness="ready"
        requiredSlotKeys={[]}
        uploadedTypes={[]}
        countdown={null}
        checkoutError={null}
        onDismissCheckoutError={() => undefined}
        onCancelCheckout={() => undefined}
        checkout={checkout}
        embeddedUrl="https://pay.ziina.com/embed/abc"
        fincraInline={null}
        confirming={false}
        sessionLoading={false}
        showPaddleRetry={false}
        termsAccepted
        onTermsAcceptedChange={() => undefined}
        termsError={null}
        onTermsError={() => undefined}
        onPrevious={onPrevious}
      />,
    );
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPrevious).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Go back and cancel" })).toBeInTheDocument();
  });

  it("keeps Previous on a resumed checkout, then clears the session and leaves", async () => {
    const user = userEvent.setup();
    const onPrevious = vi.fn();
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: true,
            data: { provider: "stripe", clientSecret: "cs_should_not_start", publishableKey: "pk_test" },
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const checkoutPosts = () =>
      fetchMock.mock.calls.filter((call) => {
        const [input, init] = call;
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
        return method === "POST" && url.includes("/checkout");
      });
    const resumedApp = {
      ...choiceApp,
      paymentStatus: "checkout_created" as const,
      catalogCurrency: "ZAR",
      paymentChoices: [
        {
          provider: "stripe" as const,
          isDefault: true,
          defaultCurrency: "ZAR",
          currencies: [{ code: "ZAR", amountMinor: "1500" }],
        },
        {
          provider: "ziina" as const,
          isDefault: false,
          defaultCurrency: "USD",
          currencies: [{ code: "USD", amountMinor: "18000" }],
        },
      ],
    };
    const rerender: { current: ReturnType<typeof render>["rerender"] } = { current: () => undefined };
    const onLeaveCheckout = vi.fn(async () => {
      rerender.current(
        <DraftPaymentSection {...props} app={{ ...resumedApp, paymentStatus: "unpaid" }} stripeHold={null} />,
      );
      return true;
    });
    const props = {
      applicationId: "app-1",
      app: resumedApp,
      paymentReadiness: "ready" as const,
      requiredSlotKeys: [],
      uploadedTypes: [],
      countdown: null,
      checkoutError: null,
      onDismissCheckoutError: () => undefined,
      onCancelCheckout: () => undefined,
      checkout,
      embeddedUrl: null,
      fincraInline: null,
      confirming: false,
      sessionLoading: false,
      showPaddleRetry: false,
      termsAccepted: true,
      onTermsAcceptedChange: () => undefined,
      termsError: null,
      onTermsError: () => undefined,
      onPrevious,
      onLeaveCheckout,
      stripeHold: { currency: "ZAR" } as { currency: string } | null,
    };
    const view = render(<DraftPaymentSection {...props} />);
    rerender.current = view.rerender;

    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Previous" })).toHaveLength(1);
    expect(screen.getByText("payment.resumeHint")).toBeInTheDocument();
    expect(screen.getByText("payment.stripeFormPending")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "payment.continuePayment" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "payment.applePayOption" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "payment.googlePayOption" })).toBeInTheDocument();
    expect(checkoutPosts()).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPrevious).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Go back and cancel" }));
    expect(onLeaveCheckout).toHaveBeenCalledTimes(1);
    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(checkoutPosts()).toHaveLength(0);

    onPrevious.mockClear();
    view.rerender(
      <DraftPaymentSection {...props} app={{ ...resumedApp, paymentStatus: "unpaid" }} stripeHold={null} />,
    );
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Previous" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Go back and cancel" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onLeaveCheckout).toHaveBeenCalledTimes(1);
    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(checkoutPosts()).toHaveLength(0);
    vi.unstubAllGlobals();
  });

  it("cancels an open Stripe session before leaving while the application is still unpaid", async () => {
    const user = userEvent.setup();
    const onPrevious = vi.fn();
    const onLeaveCheckout = vi.fn(async () => true);
    render(
      <DraftPaymentSection
        applicationId="app-1"
        app={choiceApp}
        paymentReadiness="ready"
        requiredSlotKeys={[]}
        uploadedTypes={[]}
        countdown={null}
        checkoutError={null}
        onDismissCheckoutError={() => undefined}
        onCancelCheckout={() => undefined}
        checkout={checkout}
        embeddedUrl={null}
        fincraInline={null}
        confirming={false}
        sessionLoading={false}
        showPaddleRetry={false}
        termsAccepted
        onTermsAcceptedChange={() => undefined}
        termsError={null}
        onTermsError={() => undefined}
        onPrevious={onPrevious}
        onLeaveCheckout={onLeaveCheckout}
        stripeSession={{ clientSecret: "cs_test", publishableKey: "pk_test" }}
        stripeHold={{ currency: "NGN" }}
      />,
    );
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(onPrevious).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Go back and cancel" }));
    expect(onLeaveCheckout).toHaveBeenCalledTimes(1);
    expect(onPrevious).toHaveBeenCalledTimes(1);
  });
});
