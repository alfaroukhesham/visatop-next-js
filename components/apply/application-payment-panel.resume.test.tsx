/** @vitest-environment jsdom */

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicApplication } from "@/lib/applications/public-application";

const harness = vi.hoisted(() => ({
  push: vi.fn(),
  cancelCheckout: vi.fn(async () => true),
  setCheckoutSessionOpen: vi.fn(),
  paymentChoices: null as PublicApplication["paymentChoices"],
  registeredCancel: null as null | (() => Promise<boolean> | boolean),
  paymentStatus: "checkout_created",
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
      paymentStatus: harness.paymentStatus,
      isGuest: true,
      guestEmail: "ada@mail.com",
      applicant: {
        fullName: "Ada",
        dateOfBirth: "1990-01-01",
        passportNumber: "P123",
        email: "ada@mail.com",
      },
      checkoutOffer: null,
      paymentChoices: harness.paymentChoices,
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
    harness.paymentStatus = "checkout_created";
    harness.setCheckoutSessionOpen.mockReset();
    harness.paymentChoices = null;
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

  it("keeps a restored Stripe checkout on the choice summary until the applicant continues", async () => {
    harness.paymentChoices = [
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
          { code: "AED", amountMinor: "66000" },
        ],
      },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: true,
            meta: { requestId: "req-stripe" },
            data: { kind: "stripe_summary", provider: "stripe", currency: "NGN" },
          }),
          { status: 200 },
        ),
      ),
    );
    render(<ApplicationPaymentPanel applicationId="app-1" />);
    expect(await screen.findByTestId("payment-provider-choice")).toBeInTheDocument();
    expect(screen.getByText("payment.resumeHint")).toBeInTheDocument();
    expect(screen.queryByTestId("stripe-embedded-checkout")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "payment.continuePayment" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).toBeChecked();
  });

  it("shows a restored Ziina checkout on the Ziina row when payment choices are present", async () => {
    harness.paymentChoices = [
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
          { code: "AED", amountMinor: "66000" },
        ],
      },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: true,
            meta: { requestId: "req-ziina-open" },
            data: { kind: "open", embeddedUrl: "https://pay.ziina.com/embed/abc", currency: "AED" },
          }),
          { status: 200 },
        ),
      ),
    );
    render(<ApplicationPaymentPanel applicationId="app-1" />);
    expect(await screen.findByTestId("payment-provider-choice")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /payment\.ziinaOption/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /payment\.stripeOption/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByTitle("payment.iframeTitle")).toBeInTheDocument();
    expect(screen.getByTestId("payment-choice-ziina")).toContainElement(screen.getByTitle("payment.iframeTitle"));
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

  it("ignores a repeat cancel and does not restore Ziina after the in-flight cancel releases checkout", async () => {
    const resolvers: Array<(value: boolean) => void> = [];
    harness.cancelCheckout.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolvers.push(resolve);
        }),
    );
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
    const cancel = await screen.findByRole("button", { name: "payment.cancelAndReset" });
    await user.click(cancel);
    expect(cancel).toBeDisabled();
    expect(screen.queryByTitle("payment.iframeTitle")).not.toBeInTheDocument();
    expect(resolvers).toHaveLength(1);

    const repeat = harness.registeredCancel?.();
    expect(resolvers).toHaveLength(1);
    await expect(repeat).resolves.toBe(false);

    const pending = harness.cancelCheckout.mock.results[0]?.value as Promise<boolean>;
    await act(async () => {
      resolvers[0]?.(true);
      await pending;
    });
    expect(screen.queryByTitle("payment.iframeTitle")).not.toBeInTheDocument();
  });

  it("does not resume Ziina while cancel is in flight before checkout_created", async () => {
    let resolveCancel: (value: boolean) => void = () => undefined;
    harness.cancelCheckout.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveCancel = resolve;
        }),
    );
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: true,
            meta: { requestId: "req-ziina" },
            data: { kind: "open", embeddedUrl: "https://pay.ziina.com/embed/abc" },
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    const view = render(<ApplicationPaymentPanel applicationId="app-1" />);
    expect(await screen.findByTitle("payment.iframeTitle")).toBeInTheDocument();
    const fetchesBeforeCancel = fetchMock.mock.calls.length;

    harness.paymentStatus = "unpaid";
    view.rerender(<ApplicationPaymentPanel applicationId="app-1" />);
    expect(screen.getByTitle("payment.iframeTitle")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "payment.cancelAndReset" }));
    expect(screen.queryByTitle("payment.iframeTitle")).not.toBeInTheDocument();

    harness.paymentStatus = "checkout_created";
    view.rerender(<ApplicationPaymentPanel applicationId="app-1" />);
    expect(fetchMock.mock.calls.length).toBe(fetchesBeforeCancel);
    expect(screen.queryByTitle("payment.iframeTitle")).not.toBeInTheDocument();

    await act(async () => {
      resolveCancel(true);
    });
    expect(screen.queryByTitle("payment.iframeTitle")).not.toBeInTheDocument();
  });
});
