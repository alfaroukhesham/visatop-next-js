/** @vitest-environment jsdom */

import type { ReactElement } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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

    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveClass("theme-client");
    expect(screen.getByRole("button", { name: "Keep paying" })).toHaveClass("bg-background");
    expect(screen.getByRole("button", { name: "Go back and cancel" })).toHaveClass("bg-primary");
    expect(screen.getByRole("button", { name: "Go back and cancel" })).not.toHaveClass("bg-destructive");
    expect(dialog).toHaveAttribute("aria-labelledby");
    expect(dialog).toHaveAttribute("aria-describedby");
    const labelledBy = dialog.getAttribute("aria-labelledby") ?? "";
    const describedBy = dialog.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(labelledBy)).toHaveTextContent("Cancel this payment?");
    expect(document.getElementById(describedBy)).toHaveTextContent(
      "Going back will cancel this payment. Your card won't be charged, and you can pay again after making changes.",
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Keep paying" })).toHaveFocus());
    await user.click(screen.getByRole("button", { name: "Keep paying" }));
    expect(onKeepPaying).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Go back and cancel" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.keyboard("{Escape}");
    expect(onKeepPaying).toHaveBeenCalledTimes(2);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("traps focus and does not confirm while payment is being confirmed", async () => {
    const user = userEvent.setup();
    const onKeepPaying = vi.fn();
    const onConfirm = vi.fn();
    wrap(
      <CancelOpenCheckoutDialog
        open
        pending={false}
        confirmDisabled
        error={null}
        onKeepPaying={onKeepPaying}
        onConfirm={onConfirm}
      />,
    );

    const dialog = screen.getByRole("alertdialog");
    const keep = screen.getByRole("button", { name: "Keep paying" });
    const back = screen.getByRole("button", { name: "Go back and cancel" });
    expect(back).toBeDisabled();
    const portal = dialog.closest("[data-slot='dialog-portal']");
    await waitFor(() => expect(keep).toHaveFocus());
    await user.tab();
    expect(back).not.toHaveFocus();
    expect(portal?.contains(document.activeElement)).toBe(true);
    await user.tab({ shift: true });
    expect(back).not.toHaveFocus();
    expect(portal?.contains(document.activeElement)).toBe(true);
    await user.keyboard("{Escape}");
    expect(onKeepPaying).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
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
