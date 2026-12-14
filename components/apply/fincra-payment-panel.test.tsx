/** @vitest-environment jsdom */

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/client/customer-i18n-provider", () => ({
  useCustomerT: () => (key: string) => {
    const map: Record<string, string> = {
      "payment.securePayment": "Secure payment",
      "payment.cancelPayment": "Cancel",
    };
    return map[key] ?? key;
  },
}));

import { FincraPaymentPanel } from "./fincra-payment-panel";
import { isFincraPaymentHistoryState } from "@/lib/payments/fincra-payment-frame";

describe("FincraPaymentPanel", () => {
  afterEach(() => {
    cleanup();
    document.body.replaceChildren();
    window.history.replaceState(null, "");
  });

  it("pushes a history entry and closes when the browser goes back", () => {
    const onClose = vi.fn();
    render(
      <FincraPaymentPanel onClose={onClose}>
        <p>Form</p>
      </FincraPaymentPanel>,
    );
    expect(isFincraPaymentHistoryState(window.history.state)).toBe(true);
    expect(screen.getByText("Secure payment")).toBeInTheDocument();
    window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes from the Cancel button and drops the history entry", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    render(
      <FincraPaymentPanel onClose={onClose}>
        <p>Form</p>
      </FincraPaymentPanel>,
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    cleanup();
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
  });
});
