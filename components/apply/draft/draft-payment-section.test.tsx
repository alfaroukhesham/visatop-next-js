/** @vitest-environment jsdom */

import { useEffect, useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicApplication } from "@/lib/applications/public-application";

vi.mock("@/components/client/customer-i18n-provider", () => ({
  useCustomerT: () => (key: string) => {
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
    const statuses = screen.getAllByRole("status", { hidden: true });
    expect(statuses).toHaveLength(1);
    expect(statuses[0]).toHaveTextContent("Confirming your payment…");
    expect(statuses[0]).toHaveAttribute("aria-live", "polite");
    expect(statuses[0].closest(".border-primary")).toContainElement(statuses[0]);
    expect(previous.parentElement).not.toContainElement(statuses[0]);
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
});
