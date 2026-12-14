/** @vitest-environment jsdom */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { StrictMode } from "react";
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
    await act(async () => {
      await Promise.resolve();
    });
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
  });

  it("hides the WhatsApp button at every width while the panel is open", () => {
    const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
    const hideRule = css.match(
      /html:has\(\[data-fincra-payment-panel\]\) a\[data-whatsapp-fab\]\s*\{[^}]*display:\s*none/,
    );
    expect(hideRule).not.toBeNull();
    const mediaAt = css.indexOf("@media (max-width: 1024px)");
    expect(css.indexOf("html:has([data-fincra-payment-panel]) a[data-whatsapp-fab]")).toBeLessThan(mediaAt);
    render(
      <FincraPaymentPanel onClose={() => undefined}>
        <p>Form</p>
      </FincraPaymentPanel>,
    );
    expect(document.querySelector("[data-fincra-payment-panel]")).toBeTruthy();
    cleanup();
    expect(document.querySelector("[data-fincra-payment-panel]")).toBeNull();
  });

  it("scrolls the panel under the header and skips animation when motion is reduced", () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    const matchMedia = vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query === "(prefers-reduced-motion: reduce)",
          media: query,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          dispatchEvent: () => false,
          onchange: null,
          addListener: () => undefined,
          removeListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    render(
      <FincraPaymentPanel onClose={() => undefined}>
        <p>Form</p>
      </FincraPaymentPanel>,
    );
    const panel = document.querySelector("[data-fincra-payment-panel]");
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
    expect(scrollIntoView.mock.instances[0]).toBe(panel);
    matchMedia.mockRestore();
    delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("keeps one history entry when StrictMode mounts the panel twice", async () => {
    const onClose = vi.fn();
    const push = vi.spyOn(window.history, "pushState");
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    render(
      <StrictMode>
        <FincraPaymentPanel onClose={onClose}>
          <p>Form</p>
        </FincraPaymentPanel>
      </StrictMode>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledTimes(1);
    expect(isFincraPaymentHistoryState(window.history.state)).toBe(true);
    cleanup();
    await act(async () => {
      await Promise.resolve();
    });
    expect(back).toHaveBeenCalledTimes(1);
    push.mockRestore();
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
