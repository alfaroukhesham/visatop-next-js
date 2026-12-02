/** @vitest-environment jsdom */

import type { ReactElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CustomerI18nProvider } from "@/components/client/customer-i18n-provider";
import { getEnglishCustomerMessages } from "@/lib/i18n/load-customer-catalog";
import { CancelOpenCheckoutDialog } from "./cancel-open-checkout-dialog";

const en = getEnglishCustomerMessages();

const wrap = (ui: ReactElement) =>
  render(
    <CustomerI18nProvider locale="en" messages={en} fallback={en}>
      {ui}
    </CustomerI18nProvider>,
  );

afterEach(() => {
  cleanup();
});

describe("CancelOpenCheckoutDialog", () => {
  it("explains that going back cancels payment and offers both actions", async () => {
    const user = userEvent.setup();
    const onKeepPaying = vi.fn();
    const onConfirm = vi.fn();
    wrap(
      <CancelOpenCheckoutDialog
        open
        pending={false}
        error={null}
        onKeepPaying={onKeepPaying}
        onConfirm={onConfirm}
      />,
    );

    expect(
      screen.getByText("Going back will cancel this payment. You can pay again after making changes."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep paying" }));
    expect(onKeepPaying).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Go back and cancel" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("shows an inline error and keeps the dialog open", () => {
    wrap(
      <CancelOpenCheckoutDialog
        open
        pending={false}
        error="We couldn't cancel this payment. Stay on this page and try again."
        onKeepPaying={() => undefined}
        onConfirm={() => undefined}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(/couldn't cancel this payment/i);
    expect(screen.getByRole("button", { name: "Go back and cancel" })).toBeEnabled();
  });
});
