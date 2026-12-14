/** @vitest-environment jsdom */

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicApplication } from "@/lib/applications/public-application";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

vi.mock("@/components/client/customer-i18n-provider", () => ({
  useCustomerT: () => (key: string) => key,
  useCustomerLocale: () => "en",
}));

vi.mock("@/components/apply/checkout-quote-provider", () => ({
  useCheckoutQuoteOptional: () => null,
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
    cancelCheckout: async () => true,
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
  });
});
