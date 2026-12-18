/** @vitest-environment jsdom */

import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerI18nProvider } from "@/components/client/customer-i18n-provider";
import { StripeSessionChoice } from "@/components/apply/stripe-elements-checkout";
import { getCustomerI18nBundle } from "@/lib/i18n/load-customer-catalog";
import type { TPublicPaymentChoice } from "@/lib/applications/public-application";

const harness = vi.hoisted(() => ({
  confirm: vi.fn(),
  state: "success" as "success" | "loading" | "error",
}));

vi.mock("@stripe/react-stripe-js/checkout", () => ({
  CheckoutElementsProvider: ({ children }: { children: ReactNode }) => children,
  ExpressCheckoutElement: () => (
    <button type="button" data-testid="stripe-link-element">
      Link
    </button>
  ),
  PaymentElement: () => <div data-testid="stripe-card-element" />,
  useCheckoutElements: () => {
    if (harness.state === "loading") return { type: "loading" as const };
    if (harness.state === "error") return { type: "error" as const, error: { message: "Stripe failed to load" } };
    return { type: "success" as const, checkout: { confirm: harness.confirm } };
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

const renderSession = (
  extra: {
    onBack?: () => void;
    onOtherProvider?: (selection: { provider: "stripe" | "ziina"; currency: string }) => void;
    onError?: (message: string) => void;
  } = {},
) => {
  const bundle = getCustomerI18nBundle("en");
  return render(
    <CustomerI18nProvider locale="en" messages={bundle.messages} fallback={bundle.fallback}>
      <StripeSessionChoice
        choices={nigeria}
        termsAccepted
        onTermsAcceptedChange={() => undefined}
        termsError={null}
        onTermsError={() => undefined}
        onBack={extra.onBack ?? (() => undefined)}
        onError={extra.onError ?? (() => undefined)}
        onOtherProvider={extra.onOtherProvider ?? (() => undefined)}
        sessionCurrency="NGN"
      />
    </CustomerI18nProvider>,
  );
};

describe("StripeSessionChoice", () => {
  afterEach(() => {
    cleanup();
    harness.confirm.mockReset();
    harness.state = "success";
  });

  it("mounts Express Checkout Link before the provider is locked and keeps Ziina selectable", async () => {
    const user = userEvent.setup();
    renderSession();
    const link = screen.getByTestId("stripe-link-element");
    expect(link).toHaveTextContent("Link");
    expect(screen.getByTestId("stripe-express-checkout")).toContainElement(link);
    expect(screen.getByRole("heading", { name: "Express checkout" })).toBeInTheDocument();
    expect(
      screen.getByTestId("stripe-express-checkout").compareDocumentPosition(screen.getByText("OR")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByTestId("stripe-payment-element")).toContainElement(screen.getByTestId("stripe-card-element"));
    await user.click(screen.getByRole("radio", { name: /Ziina/ }));
    expect(screen.getByRole("radio", { name: /Ziina/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Card, Apple Pay, and Google Pay/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(screen.getByTestId("stripe-link-element")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Place order" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Back" })).toBeEnabled();
  });

  it("disables Place order and Back for the whole confirm and ignores a second click", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    let resolveConfirm: (value: { type: "error"; error: { message: string } }) => void = () => undefined;
    harness.confirm.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    renderSession({ onBack });
    const place = screen.getByRole("button", { name: "Place order" });
    const back = screen.getByRole("button", { name: "Back" });
    await user.click(place);
    expect(harness.confirm).toHaveBeenCalledTimes(1);
    expect(harness.confirm).toHaveBeenCalledWith({ redirect: "always" });
    expect(place).toBeDisabled();
    expect(back).toBeDisabled();
    fireEvent.click(place);
    fireEvent.click(back);
    expect(harness.confirm).toHaveBeenCalledTimes(1);
    expect(onBack).not.toHaveBeenCalled();
    resolveConfirm({ type: "error", error: { message: "Card was declined" } });
    expect(await screen.findByRole("button", { name: "Place order" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Back" })).toBeEnabled();
  });
});
