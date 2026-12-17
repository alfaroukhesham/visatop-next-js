/** @vitest-environment jsdom */

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicApplication } from "@/lib/applications/public-application";

const harness = vi.hoisted(() => ({
  push: vi.fn(),
  cancelCheckout: vi.fn(async () => true),
  setCheckoutSessionOpen: vi.fn(),
  registeredCancel: null as null | (() => Promise<boolean> | boolean),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: harness.push }),
}));

vi.mock("@/components/client/customer-i18n-provider", () => ({
  useCustomerT: () => (key: string) => key,
  useCustomerLocale: () => "en",
}));

vi.mock("@/components/apply/checkout-quote-provider", () => ({
  useCheckoutQuoteOptional: () => ({
    setCheckoutSessionOpen: harness.setCheckoutSessionOpen,
    registerCancelCheckout: (cancel: (() => Promise<boolean> | boolean) | null) => {
      harness.registeredCancel = cancel;
    },
    cancelCheckout: () => {
      void harness.registeredCancel?.();
    },
    setPaymentConfirming: () => undefined,
    refreshQuote: () => undefined,
    setPaying: () => undefined,
    payBlocked: false,
    payDescribedBy: null,
    termsResetKey: 0,
  }),
}));

vi.mock("@/components/apply/fincra-inline-checkout", () => ({
  FincraInlineCheckout: () => <div data-testid="fincra-frame" />,
}));

vi.mock("@/components/apply/draft/use-application-draft", () => ({
  useApplicationDraft: () => ({
    app: {
      id: "app-1",
      paymentStatus: "checkout_created",
      isGuest: true,
      guestEmail: "ada@mail.com",
      applicant: {
        fullName: "Ada",
        dateOfBirth: "1990-01-01",
        passportNumber: "P123",
        email: "ada@mail.com",
      },
      checkoutOffer: null,
    } as PublicApplication,
    loading: false,
    error: null,
    lostCheckoutSession: false,
    actionMsg: null,
    setActionMsg: () => undefined,
    countdown: null,
    setCountdown: () => undefined,
    load: async () => undefined,
    cancelCheckout: () => harness.cancelCheckout(),
    members: [],
    memberStates: {},
    uploadPresence: { memberRequiredUploads: [] },
  }),
}));

import { ApplicationPaymentPanel } from "./application-payment-panel";

const inlineSession = {
  ok: true,
  meta: { requestId: "req-1" },
  data: {
    kind: "fincra_inline",
    checkout: {
      provider: "fincra",
      mode: "inline",
      key: "pk_test",
      amount: 100,
      currency: "NGN",
      paymentMethods: ["card"],
      customer: { name: "Ada", email: "ada@mail.com" },
      reference: "pay_resume",
      feeBearer: "business",
      metadata: {},
    },
  },
};

describe("ApplicationPaymentPanel resume", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    harness.push.mockReset();
    harness.cancelCheckout.mockReset();
    harness.cancelCheckout.mockResolvedValue(true);
    harness.registeredCancel = null;
    harness.setCheckoutSessionOpen.mockReset();
  });

  it("does not auto-open the payment frame for a restored inline checkout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(inlineSession), { status: 200 })),
    );
    render(<ApplicationPaymentPanel applicationId="app-1" />);
    expect(await screen.findByRole("button", { name: "payment.tryAgain" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "payment.editDetails" })).toBeInTheDocument();
    expect(screen.queryByTestId("fincra-frame")).not.toBeInTheDocument();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByTestId("fincra-frame")).not.toBeInTheDocument();
    expect(harness.setCheckoutSessionOpen).toHaveBeenCalledWith(true);
  });

  it("cancels the open checkout before Edit details and stays when cancel fails", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(inlineSession), { status: 200 })),
    );
    harness.cancelCheckout.mockResolvedValue(false);
    render(<ApplicationPaymentPanel applicationId="app-1" />);
    const edit = await screen.findByRole("button", { name: "payment.editDetails" });
    expect(harness.setCheckoutSessionOpen).toHaveBeenLastCalledWith(true);
    await user.click(edit);
    expect(harness.cancelCheckout).toHaveBeenCalledTimes(1);
    expect(harness.push).not.toHaveBeenCalled();
    harness.cancelCheckout.mockResolvedValue(true);
    await user.click(edit);
    expect(harness.push).toHaveBeenCalledTimes(1);
  });

  it("removes the Ziina iframe before the cancel request resolves", async () => {
    let resolveCancel: (value: boolean) => void = () => undefined;
    harness.cancelCheckout.mockImplementation(() => {
      expect(screen.queryByTitle("payment.iframeTitle")).not.toBeInTheDocument();
      return new Promise<boolean>((resolve) => {
        resolveCancel = resolve;
      });
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              ok: true,
              meta: { requestId: "req-ziina" },
              data: { kind: "open", embeddedUrl: "https://pay.ziina.com/embed/abc" },
            }),
            { status: 200 },
          ),
      ),
    );
    const user = userEvent.setup();
    render(<ApplicationPaymentPanel applicationId="app-1" />);
    expect(await screen.findByTitle("payment.iframeTitle")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "payment.cancelAndReset" }));
    expect(screen.queryByTitle("payment.iframeTitle")).not.toBeInTheDocument();
    expect(harness.cancelCheckout).toHaveBeenCalledTimes(1);
    let settled = false;
    const pending = harness.cancelCheckout.mock.results[0]?.value as Promise<boolean>;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    await act(async () => {
      resolveCancel(true);
      await pending;
    });
  });
});
