/** @vitest-environment jsdom */

import type { ReactElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerI18nProvider } from "@/components/client/customer-i18n-provider";
import { getEnglishCustomerMessages } from "@/lib/i18n/load-customer-catalog";
import { ApplyJumpAheadProvider } from "./apply-jump-ahead";
import { ApplyStepsRail } from "./apply-steps-rail";

const en = getEnglishCustomerMessages();

const pushMock = vi.fn();
const quoteState = vi.hoisted(() => ({
  checkoutSessionOpen: false,
  paymentConfirming: false,
  cancelOpenCheckout: vi.fn(async () => true),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("@/components/apply/checkout-quote-provider", () => ({
  useCheckoutQuoteOptional: () => quoteState,
}));

const wrap = (ui: ReactElement) =>
  render(
    <CustomerI18nProvider locale="en" messages={en} fallback={en}>
      <ApplyJumpAheadProvider>{ui}</ApplyJumpAheadProvider>
    </CustomerI18nProvider>,
  );

afterEach(() => {
  cleanup();
  pushMock.mockClear();
  quoteState.checkoutSessionOpen = false;
  quoteState.paymentConfirming = false;
  quoteState.cancelOpenCheckout.mockClear();
});

describe("ApplyStepsRail on documents (ready)", () => {
  it("does not link Trip to marketing home and keeps the current step non-navigable", () => {
    wrap(
      <ApplyStepsRail
        currentStep={3}
        phase="documents"
        applicationId="app-1"
        tripHref="/apply/start?nationality=IN"
      />,
    );

    expect(screen.getByText(/Step 2 of 5/)).toHaveTextContent("Documents");
    expect(screen.getByText("Docs")).toHaveClass("sm:hidden");
    expect(screen.getAllByText("Documents").some((el) => el.className.includes("hidden sm:inline"))).toBe(
      true,
    );
    const trip = screen.getByRole("button", { name: /trip, completed/i });
    expect(trip.tagName).toBe("BUTTON");
    const current = screen.getByText("2").closest("[aria-current='step']");
    expect(current).toBeTruthy();
    expect(current?.tagName).not.toBe("A");
    expect(current?.tagName).toBe("BUTTON");
  });

  it("announces a persistent jump-ahead hint when an upcoming step is tapped", async () => {
    const user = userEvent.setup();
    wrap(
      <ApplyStepsRail
        currentStep={3}
        phase="documents"
        applicationId="app-1"
        tripHref="/apply/start?nationality=IN"
      />,
    );

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /details/i }));
    const hint = screen.getByRole("status");
    expect(hint).toHaveAttribute("aria-live", "polite");
    expect(hint).toHaveTextContent(/finish this step first/i);
    expect(screen.getByRole("button", { name: /details/i })).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByRole("button", { name: /pay, completed/i })).not.toBeInTheDocument();
  });

  it("includes the last traveller on completed Details during Pay", async () => {
    const user = userEvent.setup();
    wrap(
      <ApplyStepsRail
        currentStep={4}
        applicationId="party-primary"
        tripHref="/apply/start?nationality=IN"
        detailsTravellerId="traveller-b"
      />,
    );

    await user.click(screen.getByRole("button", { name: /details, completed/i }));
    expect(pushMock).toHaveBeenCalledWith(
      "/apply/applications/party-primary?screen=details&traveller=traveller-b",
    );
  });

  it("navigates to an earlier completed step on the payment rail", async () => {
    const user = userEvent.setup();
    wrap(
      <ApplyStepsRail
        currentStep={4}
        applicationId="app-1"
        tripHref="/apply/start?nationality=IN"
      />,
    );

    await user.click(screen.getByRole("button", { name: /details, completed/i }));
    expect(pushMock).toHaveBeenCalledWith("/apply/applications/app-1?screen=details");
    await user.click(screen.getByRole("button", { name: /documents, completed/i }));
    expect(pushMock).toHaveBeenCalledWith("/apply/applications/app-1?screen=ready");
  });

  it("shows the same jump-ahead hint when the current step is tapped", async () => {
    const user = userEvent.setup();
    wrap(
      <ApplyStepsRail
        currentStep={3}
        phase="documents"
        applicationId="app-1"
        tripHref="/apply/start?nationality=IN"
      />,
    );

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await user.click(screen.getByText("2").closest("[aria-current='step']") as HTMLElement);
    const hint = screen.getByRole("status");
    expect(hint).toHaveTextContent(/finish this step first/i);
    await user.click(hint);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("does not invent a home link when tripHref is missing", () => {
    wrap(<ApplyStepsRail currentStep={3} phase="documents" applicationId="app-1" />);
    expect(screen.queryByRole("button", { name: /trip, completed/i })).not.toBeInTheDocument();
  });

  it("keeps ticks on steps already finished while Trip is the step being edited", () => {
    wrap(
      <ApplyStepsRail
        currentStep={2}
        includeExtras
        applicationId="app-1"
        completedThrough={3}
        tripHref="/apply/start?nationality=IN&application=app-1"
      />,
    );
    expect(screen.getByText(/Step 1 of 6/)).toHaveTextContent("Trip");
    expect(screen.getByText("1").closest("[aria-current='step']")).toBeTruthy();
    expect(screen.getByRole("button", { name: /documents, completed/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /details, completed/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /extras, completed/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^pay$/i })).toHaveAttribute("aria-disabled", "true");
  });

  it("inserts Extras between Details and Pay when insurance is offered", () => {
    wrap(
      <ApplyStepsRail
        currentStep={4}
        phase="extras"
        includeExtras
        applicationId="app-1"
        tripHref="/apply/start?nationality=IN&application=app-1&extras=1"
      />,
    );
    expect(screen.getByText(/Step 4 of 6/)).toHaveTextContent("Extras");
    expect(screen.getByRole("button", { name: /details, completed/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^pay$/i })).toHaveAttribute("aria-disabled", "true");
  });

  it("does not leave an open checkout while payment is confirming", async () => {
    const user = userEvent.setup();
    quoteState.checkoutSessionOpen = true;
    quoteState.paymentConfirming = false;
    const view = wrap(
      <ApplyStepsRail
        currentStep={5}
        includeExtras
        applicationId="app-1"
        tripHref="/apply/start?nationality=IN&application=app-1&extras=1"
      />,
    );

    await user.click(screen.getByRole("button", { name: /extras, completed/i }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    quoteState.paymentConfirming = true;
    view.rerender(
      <CustomerI18nProvider locale="en" messages={en} fallback={en}>
        <ApplyJumpAheadProvider>
          <ApplyStepsRail
            currentStep={5}
            includeExtras
            applicationId="app-1"
            tripHref="/apply/start?nationality=IN&application=app-1&extras=1"
          />
        </ApplyJumpAheadProvider>
      </CustomerI18nProvider>,
    );

    const back = screen.getByRole("button", { name: /extras, completed/i, hidden: true });
    const confirm = screen.getByRole("button", { name: "Go back and cancel" });
    expect(back).toBeDisabled();
    expect(back).toHaveAttribute("aria-disabled", "true");
    expect(back).toHaveAttribute("title", "Confirming your payment…");
    expect(confirm).toBeDisabled();
    await user.click(confirm);
    expect(quoteState.cancelOpenCheckout).not.toHaveBeenCalled();
    expect(pushMock).not.toHaveBeenCalled();
  });
});
