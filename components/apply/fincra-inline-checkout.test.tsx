/** @vitest-environment jsdom */

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const initialize = vi.fn();

vi.mock("@/components/client/customer-i18n-provider", () => ({
  useCustomerT: () => (key: string) => {
    const map: Record<string, string> = {
      "payment.preparingCheckout": "Preparing Secure Checkout...",
      "payment.completeInWidget": "Complete your payment in the window.",
      "payment.fincraWindowClosed": "Payment window closed.",
      "payment.continueFincraPayment": "Continue payment",
      "payment.fincraLaunchFailed": "The payment window didn't open. Choose Continue payment to try again.",
      "checkout.confirmingWithServers": "Confirming with our servers…",
      "checkout.errors.failedDot": "Checkout failed.",
    };
    return map[key] ?? key;
  },
}));

vi.mock("@/lib/payments/fincra-inline", async () => {
  const actual = await vi.importActual<typeof import("@/lib/payments/fincra-inline")>("@/lib/payments/fincra-inline");
  return {
    ...actual,
    loadFincraInlineScript: vi.fn(async () => ({ initialize })),
  };
});

import { FincraInlineCheckout } from "./fincra-inline-checkout";
import {
  FINCRA_INLINE_PAYMENT_METHODS,
  resetFincraInlineWidgetLockForTests,
  type TFincraInlineCheckoutData,
} from "@/lib/payments/fincra-inline";

const checkoutFor = (reference: string): TFincraInlineCheckoutData => ({
  provider: "fincra",
  mode: "inline",
  key: "pk_test",
  amount: 185000,
  currency: "NGN",
  paymentMethods: [...FINCRA_INLINE_PAYMENT_METHODS],
  customer: { name: "Ada", email: "ada@mail.com" },
  reference,
  feeBearer: "business",
  metadata: { paymentId: "pay_inline_retry" },
});

describe("FincraInlineCheckout", () => {
  beforeEach(() => {
    initialize.mockReset();
    resetFincraInlineWidgetLockForTests();
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    resetFincraInlineWidgetLockForTests();
  });

  it("opens the inline popup with server-computed values and paymentMethods", async () => {
    initialize.mockImplementation(() => undefined);

    render(
      <FincraInlineCheckout
        checkout={checkoutFor("pay_inline_retry-a1")}
        applicationId="app-1"
        onCompleted={() => undefined}
        onClosed={() => undefined}
        onHostedRedirect={() => undefined}
        onError={() => undefined}
      />,
    );

    await waitFor(() => expect(initialize).toHaveBeenCalledTimes(1));
    expect(initialize.mock.calls[0]?.[0]).toMatchObject({
      key: "pk_test",
      amount: 185000,
      currency: "NGN",
      reference: "pay_inline_retry-a1",
      paymentMethods: ["card", "bank_transfer"],
    });
    expect(screen.getByRole("button", { name: /continue payment/i })).toBeDisabled();
  });

  it("POSTs /checkout for a fresh session after close instead of reusing the old reference", async () => {
    const user = userEvent.setup();
    const onCompleted = vi.fn();
    const onClosed = vi.fn();
    const onSession = vi.fn();
    initialize.mockImplementation((options: { onClose: () => void }) => {
      options.onClose();
    });
    const nextCheckout = checkoutFor("pay_inline_retry-a2");
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ ok: true, data: nextCheckout }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const view = render(
      <FincraInlineCheckout
        checkout={checkoutFor("pay_inline_retry-a1")}
        applicationId="app-1"
        onCompleted={onCompleted}
        onClosed={onClosed}
        onSession={onSession}
        onHostedRedirect={() => undefined}
        onError={() => undefined}
      />,
    );

    await waitFor(() => expect(initialize).toHaveBeenCalledTimes(1));
    expect(initialize.mock.calls[0]?.[0]).toMatchObject({ reference: "pay_inline_retry-a1" });
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Payment window closed.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /continue payment/i }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(JSON.parse(String(init?.body))).toEqual({
      applicationId: "app-1",
      termsAccepted: true,
    });
    await waitFor(() => expect(onSession).toHaveBeenCalledWith(nextCheckout));
    expect(initialize).toHaveBeenCalledTimes(1);

    view.rerender(
      <FincraInlineCheckout
        checkout={nextCheckout}
        applicationId="app-1"
        onCompleted={onCompleted}
        onClosed={onClosed}
        onSession={onSession}
        onHostedRedirect={() => undefined}
        onError={() => undefined}
      />,
    );
    await waitFor(() => expect(initialize).toHaveBeenCalledTimes(2));
    expect(initialize.mock.calls[1]?.[0]).toMatchObject({ reference: "pay_inline_retry-a2" });
    expect(onCompleted).not.toHaveBeenCalled();
  });

  it("surfaces a checkout 409 as an inline error and keeps Continue payment for retry", async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    initialize.mockImplementation((options: { onClose: () => void }) => {
      options.onClose();
    });
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: "CONFLICT", message: "Checkout cannot be started for this application" },
        }),
        { status: 409, headers: { "Content-Type": "application/json" } },
      ),
    );

    render(
      <FincraInlineCheckout
        checkout={checkoutFor("pay_inline_retry-a1")}
        applicationId="app-1"
        onCompleted={() => undefined}
        onClosed={() => undefined}
        onHostedRedirect={() => undefined}
        onError={onError}
      />,
    );

    await waitFor(() => expect(initialize).toHaveBeenCalledTimes(1));
    const retry = screen.getByRole("button", { name: /continue payment/i });
    await user.click(retry);
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(onError.mock.calls[0]?.[0]).toMatch(/cannot be started|refresh|retry/i);
    expect(screen.getByRole("button", { name: /continue payment/i })).toBeEnabled();
  });

  it("shows a failure message and leaves Continue enabled when initialize returns null", async () => {
    initialize.mockResolvedValue(null);

    render(
      <FincraInlineCheckout
        checkout={checkoutFor("pay_inline_retry-a1")}
        applicationId="app-1"
        onCompleted={() => undefined}
        onClosed={() => undefined}
        onHostedRedirect={() => undefined}
        onError={() => undefined}
      />,
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/didn't open/i);
    expect(alert.closest(".max-w-\\[450px\\]")).toBeNull();
    expect(alert.parentElement).toHaveClass("text-start");
    expect(screen.queryByText("Complete your payment in the window.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue payment/i })).toBeEnabled();
  });

  it("clears the launch error while payment is confirming and does not add a second message", async () => {
    initialize.mockResolvedValue(null);
    const view = render(
      <FincraInlineCheckout
        checkout={checkoutFor("pay_inline_retry-a1")}
        applicationId="app-1"
        confirming={false}
        onCompleted={() => undefined}
        onClosed={() => undefined}
        onHostedRedirect={() => undefined}
        onError={() => undefined}
      />,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(/didn't open/i);
    view.rerender(
      <FincraInlineCheckout
        checkout={checkoutFor("pay_inline_retry-a1")}
        applicationId="app-1"
        confirming
        onCompleted={() => undefined}
        onClosed={() => undefined}
        onHostedRedirect={() => undefined}
        onError={() => undefined}
      />,
    );

    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(screen.queryByText(/didn't open/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/with our servers/i)).not.toBeInTheDocument();
    expect(screen.queryByText("checkout.confirmingWithServers")).not.toBeInTheDocument();
    expect(view.container.querySelector('[class*="bg-card"]')).toBeNull();
  });

  it("rotates a restored session instead of launching the same reference", async () => {
    const onSession = vi.fn();
    const nextCheckout = checkoutFor("pay_inline_retry-a2");
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ ok: true, data: nextCheckout }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(
      <FincraInlineCheckout
        resume
        checkout={checkoutFor("pay_inline_retry-a1")}
        applicationId="app-1"
        onCompleted={() => undefined}
        onClosed={() => undefined}
        onSession={onSession}
        onHostedRedirect={() => undefined}
        onError={() => undefined}
      />,
    );

    await waitFor(() => expect(onSession).toHaveBeenCalledWith(nextCheckout));
    expect(initialize).not.toHaveBeenCalled();
  });
});
