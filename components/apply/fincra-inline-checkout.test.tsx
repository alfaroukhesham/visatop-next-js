/** @vitest-environment jsdom */

import { StrictMode, useState, type FC } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const initialize = vi.fn();

vi.mock("@/components/client/customer-i18n-provider", () => ({
  useCustomerT: () => (key: string) => {
    const map: Record<string, string> = {
      "payment.preparingCheckout": "Preparing secure checkout…",
      "payment.completeInWidget": "Complete your payment in the window.",
      "payment.fincraWindowClosed": "Payment window closed.",
      "payment.continueFincraPayment": "Continue to checkout",
      "payment.fincraLaunchFailed": "Checkout didn't open. Choose Continue to checkout to try again.",
      "payment.fincraOpeningHosted": "Opening secure checkout in this window.",
      "payment.fincraWatchdog": "The payment form didn't load. You can continue in this window.",
      "payment.fincraContinueHosted": "Continue to checkout",
      "checkout.confirmingWithServers": "Confirming with our servers…",
      "checkout.errors.failedDot": "Checkout failed.",
    };
    return map[key] ?? key;
  },
}));

vi.mock("@sentry/nextjs", () => ({
  captureMessage: vi.fn(),
}));

vi.mock("@/lib/payments/fincra-inline", async () => {
  const actual = await vi.importActual<typeof import("@/lib/payments/fincra-inline")>("@/lib/payments/fincra-inline");
  return {
    ...actual,
    loadFincraInlineScript: vi.fn(async () => ({ initialize })),
  };
});

import { captureMessage } from "@sentry/nextjs";
import { FincraInlineCheckout } from "./fincra-inline-checkout";
import {
  claimFincraInlineReference,
  FINCRA_INLINE_PAYMENT_METHODS,
  resetFincraInlineWidgetLockForTests,
  type TFincraInlineCheckoutData,
} from "@/lib/payments/fincra-inline";
import {
  resetFincraInlineWatchdogLimitForTests,
  setFincraInlineWatchdogLimitMsForTests,
} from "@/lib/payments/fincra-inline-watchdog";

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
    resetFincraInlineWatchdogLimitForTests();
  });

  it("posts one checkout and shows the form when Try again runs under StrictMode", async () => {
    const user = userEvent.setup();
    initialize.mockImplementation(() => undefined);
    claimFincraInlineReference("pay_inline_retry-a1");
    const nextCheckout = checkoutFor("pay_inline_retry-a2");
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ ok: true, data: nextCheckout }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const Harness: FC = () => {
      const [open, setOpen] = useState(false);
      const [resume, setResume] = useState(false);
      const [checkout, setCheckout] = useState(checkoutFor("pay_inline_retry-a1"));
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setResume(true);
              setOpen(true);
            }}
          >
            Try again
          </button>
          {open ? (
            <FincraInlineCheckout
              key={checkout.reference}
              checkout={checkout}
              applicationId="app-1"
              resume={resume}
              onCompleted={() => undefined}
              onClosed={() => undefined}
              onSession={(next) => {
                setResume(false);
                setCheckout(next);
              }}
              onHostedRedirect={() => undefined}
              onError={() => undefined}
            />
          ) : null}
        </>
      );
    };

    render(
      <StrictMode>
        <Harness />
      </StrictMode>,
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(initialize).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(initialize.mock.calls[0]?.[0]).toMatchObject({ reference: "pay_inline_retry-a2" });
    expect(screen.getByText("Complete your payment in the window.")).toBeInTheDocument();
    expect(screen.queryByText("Preparing secure checkout…")).not.toBeInTheDocument();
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
    expect(screen.getByRole("button", { name: /continue to checkout/i })).toBeDisabled();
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

    await user.click(screen.getByRole("button", { name: /continue to checkout/i }));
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

  it("surfaces a checkout 409 as an inline error and keeps Continue to checkout for retry", async () => {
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
    const retry = screen.getByRole("button", { name: /continue to checkout/i });
    await user.click(retry);
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(onError.mock.calls[0]?.[0]).toMatch(/cannot be started|refresh|retry/i);
    expect(screen.getByRole("button", { name: /continue to checkout/i })).toBeEnabled();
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

    expect(await screen.findByText(/didn't load/i)).toBeTruthy();
    expect(screen.queryByText("Complete your payment in the window.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /continue to checkout/i })).toBeEnabled();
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

    expect(await screen.findByText(/didn't load/i)).toBeTruthy();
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

    await waitFor(() => expect(screen.queryByText(/didn't load/i)).not.toBeInTheDocument());
    expect(screen.queryByText(/didn't load/i)).not.toBeInTheDocument();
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

  it("rotates an already launched reference and does not initialize it again", async () => {
    claimFincraInlineReference("pay_inline_retry-a1");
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
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(JSON.parse(String(init?.body))).toEqual({
      applicationId: "app-1",
      termsAccepted: true,
    });
    expect(screen.queryByRole("button", { name: /continue to checkout/i })).not.toBeInTheDocument();
  });

  it("stops the spinner and posts one hosted fallback when the widget never paints", async () => {
    const user = userEvent.setup();
    setFincraInlineWatchdogLimitMsForTests(0);
    initialize.mockImplementation(() => undefined);
    let resolveFetch: (value: Response) => void = () => undefined;
    vi.mocked(fetch).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );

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

    await screen.findByRole("alert");
    const fallback = screen.getByRole("button", { name: /continue to checkout/i });
    await user.click(fallback);
    const hostedCalls = () =>
      vi.mocked(fetch).mock.calls.filter(([, init]) => {
        try {
          return JSON.parse(String(init?.body ?? "")).fincraMode === "hosted";
        } catch {
          return false;
        }
      });
    await waitFor(() => expect(hostedCalls()).toHaveLength(1));
    const [, init] = hostedCalls()[0]!;
    expect(JSON.parse(String(init?.body))).toEqual({
      applicationId: "app-1",
      termsAccepted: true,
      fincraMode: "hosted",
    });
    expect(screen.getByRole("button", { name: /continue to checkout/i })).toBeDisabled();
    expect(hostedCalls()).toHaveLength(1);
    resolveFetch(
      new Response(JSON.stringify({ ok: true, data: { provider: "fincra", mode: "hosted", redirectUrl: "https://checkout.fincra.com/pay/x" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
  });

  it("skips the inline widget in the Facebook in-app browser and requests hosted checkout", async () => {
    const userAgent = vi.spyOn(window.navigator, "userAgent", "get");
    userAgent.mockReturnValue(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F79 [FBAN/FBIOS;FBAV/450.0.0.32.109;]",
    );
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          data: { provider: "fincra", mode: "hosted", redirectUrl: "https://checkout.fincra.com/pay/fb" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const onHostedRedirect = vi.fn();

    render(
      <FincraInlineCheckout
        checkout={checkoutFor("pay_inline_retry-a1")}
        applicationId="app-1"
        onCompleted={() => undefined}
        onClosed={() => undefined}
        onHostedRedirect={onHostedRedirect}
        onError={() => undefined}
      />,
    );

    expect(await screen.findByText(/opening secure checkout in this window/i)).toBeInTheDocument();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const [, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(JSON.parse(String(init?.body)).fincraMode).toBe("hosted");
    expect(initialize).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(onHostedRedirect).toHaveBeenCalledWith("https://checkout.fincra.com/pay/fb"),
    );
    userAgent.mockRestore();
  });

  it("does not rescue after the checkout unmounts", async () => {
    vi.useFakeTimers();
    try {
      setFincraInlineWatchdogLimitMsForTests(0);
      initialize.mockImplementation(() => undefined);
      const view = render(
        <FincraInlineCheckout
          checkout={checkoutFor("pay_inline_retry-a1")}
          applicationId="app-1"
          onCompleted={() => undefined}
          onClosed={() => undefined}
          onHostedRedirect={() => undefined}
          onError={() => undefined}
        />,
      );
      vi.mocked(captureMessage).mockClear();
      view.unmount();
      await vi.advanceTimersByTimeAsync(2_000);
      expect(captureMessage).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("records widget_rendered when the watchdog sees the fincra iframe and skips Sentry", async () => {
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

    const modal = document.createElement("div");
    modal.className = "fc--dist--modal";
    const iframe = document.createElement("iframe");
    iframe.setAttribute("src", "https://checkout.fincra.com/pay/fcr-p-abc");
    iframe.getBoundingClientRect = () =>
      ({
        height: 480,
        width: 320,
        top: 0,
        left: 0,
        bottom: 480,
        right: 320,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    modal.appendChild(iframe);
    document.body.appendChild(modal);

    try {
      await waitFor(() => {
        const matched = vi.mocked(fetch).mock.calls.some(([, init]) =>
          String(init?.body ?? "").includes('"eventName":"widget_rendered"'),
        );
        expect(matched).toBe(true);
      });
      const raw = vi
        .mocked(fetch)
        .mock.calls.map(([, init]) => String(init?.body ?? ""))
        .find((body) => body.includes("widget_rendered"));
      const body = JSON.parse(raw ?? "{}") as {
        applicationId?: string;
        provider?: string;
        inAppBrowser?: string;
        checkoutPath?: string;
        elapsedMs?: number;
      };
      expect(body).toMatchObject({
        applicationId: "app-1",
        provider: "fincra",
        inAppBrowser: "none",
        checkoutPath: "inline",
      });
      expect(body.elapsedMs).toEqual(expect.any(Number));
      expect(body.elapsedMs).toBeGreaterThanOrEqual(0);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(captureMessage).not.toHaveBeenCalled();
    } finally {
      modal.remove();
    }
  });
});
