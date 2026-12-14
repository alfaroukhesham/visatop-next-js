/** @vitest-environment jsdom */

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APPLY_PRIMARY_CTA_CLASS } from "@/components/apply/apply-primary-cta";

vi.mock("@/components/client/customer-i18n-provider", () => ({
  useCustomerT: () => (key: string) => {
    const map: Record<string, string> = {
      "payment.fincraOpeningHosted": "Opening secure checkout in this window.",
      "payment.fincraWatchdog": "Checkout didn't load. You can continue in this window.",
      "payment.fincraContinueHosted": "Continue to checkout",
      "payment.fincraCopyLink": "Copy checkout link",
      "payment.fincraLinkCopied": "Checkout link copied.",
      "payment.fincraCopyFailed": "Couldn't copy. Press and hold the link to copy it.",
    };
    return map[key] ?? key;
  },
}));

import { FincraHostedFallback } from "./fincra-hosted-fallback";

const installWidth = (width: number) => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => {
      const max = query.match(/max-width:\s*(\d+)/);
      return {
        matches: max ? width <= Number(max[1]) : false,
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => true,
      };
    },
  });
};

describe("FincraHostedFallback", () => {
  afterEach(() => cleanup());

  it("uses one Continue to checkout label and announces the watchdog message", () => {
    installWidth(1280);
    const opening = render(<FincraHostedFallback variant="opening" continueHref="https://checkout.fincra.com/pay/abc" />);
    expect(screen.getByRole("link", { name: "Continue to checkout" })).toBeInTheDocument();
    opening.unmount();
    installWidth(320);
    render(<FincraHostedFallback variant="watchdog" onContinue={() => undefined} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Checkout didn't load");
    const button = screen.getByRole("button", { name: "Continue to checkout" });
    expect(button.className).toContain(APPLY_PRIMARY_CTA_CLASS.split(" ")[0]);
    expect(button.className).toContain("whitespace-nowrap");
  });

  it("shows the link when copy fails and announces a successful copy", () => {
    installWidth(320);
    const href = "https://checkout.fincra.com/pay/abc";
    const { rerender } = render(
      <FincraHostedFallback
        variant="opening"
        continueHref={href}
        copyFailed
        onCopyLink={() => undefined}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Couldn't copy");
    expect(alert).toHaveTextContent(href);
    const linkText = alert.querySelector("span");
    expect(linkText?.className).not.toContain("break-all");
    expect(linkText?.querySelector("wbr")).toBeTruthy();
    rerender(
      <FincraHostedFallback
        variant="opening"
        continueHref={href}
        copied
        onCopyLink={() => undefined}
      />,
    );
    expect(document.querySelector("[aria-live='polite']")).toHaveTextContent("Checkout link copied.");
  });
});
