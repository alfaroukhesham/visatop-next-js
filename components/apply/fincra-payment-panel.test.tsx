/** @vitest-environment jsdom */

import { act, cleanup, render, screen } from "@testing-library/react";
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

  it("names the panel, focuses Cancel, and restores the previous control", () => {
    const pay = document.createElement("button");
    pay.type = "button";
    pay.textContent = "Pay";
    document.body.appendChild(pay);
    pay.focus();
    const view = render(
      <FincraPaymentPanel onClose={() => undefined}>
        <p>Form</p>
      </FincraPaymentPanel>,
    );
    const panel = document.querySelector("[data-fincra-payment-panel]");
    expect(panel?.getAttribute("aria-labelledby")).toBe("fincra-secure-payment-title");
    expect(document.getElementById("fincra-secure-payment-title")).toHaveTextContent("Secure payment");
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    view.unmount();
    expect(pay).toHaveFocus();
  });

  it("re-pins the overlay after a later style write", async () => {
    render(
      <FincraPaymentPanel onClose={() => undefined}>
        <p>Form</p>
      </FincraPaymentPanel>,
    );
    const modal = document.createElement("div");
    modal.className = "fc--dist--modal";
    document.body.appendChild(modal);
    await act(async () => {
      await Promise.resolve();
    });
    expect(modal.style.position).toBe("fixed");
    modal.style.top = "9px";
    await act(async () => {
      await Promise.resolve();
    });
    expect(modal.style.top).toBe("0px");
  });
});
