/** @vitest-environment jsdom */

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZIINA_CHECKOUT_ORIGIN, ZIINA_WIDGET_READY_MS } from "@/lib/payments/ziina-embedded";

const { track, persist } = vi.hoisted(() => ({
  track: vi.fn(),
  persist: vi.fn(),
}));

vi.mock("@/lib/analytics/clarity-checkout", () => ({
  trackClarityCheckout: (...args: unknown[]) => track(...args),
}));

vi.mock("@/lib/payments/checkout-widget-event", () => ({
  persistCheckoutWidgetEvent: (...args: unknown[]) => persist(...args),
}));

vi.mock("@/components/client/customer-i18n-provider", () => ({
  useCustomerT: () => (key: string) => key,
  useCustomerLocale: () => "en",
}));

import { ZiinaEmbeddedCheckout } from "./ziina-embedded-checkout";

const renderCheckout = () =>
  render(
    <ZiinaEmbeddedCheckout
      embeddedUrl="https://pay.ziina.com/embed/abc"
      applicationId="app-1"
      onCompleted={() => undefined}
      onFailed={() => undefined}
      onCanceled={() => undefined}
    />,
  );

const loadIframe = () => {
  const iframe = document.getElementById("ziina-checkout");
  if (!iframe) throw new Error("missing ziina iframe");
  iframe.dispatchEvent(new Event("load"));
};

afterEach(() => {
  cleanup();
  track.mockClear();
  persist.mockClear();
  vi.useRealTimers();
});

describe("ZiinaEmbeddedCheckout widget telemetry", () => {
  it("tags checkout events with in-app browser and checkout path", () => {
    renderCheckout();
    expect(track).toHaveBeenCalledWith("checkout_open", "ziina", { path: "inline", inApp: "none" });
    loadIframe();
    expect(track).toHaveBeenCalledWith("widget_opened", "ziina", { path: "inline", inApp: "none" });
  });

  it("records widget_rendered on the first Ziina-origin message and skips the timeout", () => {
    vi.useFakeTimers();
    renderCheckout();
    loadIframe();
    window.dispatchEvent(new MessageEvent("message", { origin: ZIINA_CHECKOUT_ORIGIN, data: { ready: true } }));
    vi.advanceTimersByTime(ZIINA_WIDGET_READY_MS);

    expect(track).toHaveBeenCalledWith(
      "widget_rendered",
      "ziina",
      expect.objectContaining({ path: "inline", inApp: "none", renderMs: expect.any(Number) }),
    );
    expect(persist).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "widget_rendered",
        applicationId: "app-1",
        provider: "ziina",
        inAppBrowser: "none",
        checkoutPath: "inline",
      }),
    );
    expect(persist).not.toHaveBeenCalledWith(expect.objectContaining({ event: "widget_timeout" }));
  });

  it("records widget_timeout when no Ziina message arrives after iframe load", () => {
    vi.useFakeTimers();
    renderCheckout();
    loadIframe();
    window.dispatchEvent(new MessageEvent("message", { origin: "https://evil.example", data: { ready: true } }));
    vi.advanceTimersByTime(ZIINA_WIDGET_READY_MS - 1);
    expect(persist).not.toHaveBeenCalledWith(expect.objectContaining({ event: "widget_timeout" }));
    vi.advanceTimersByTime(1);
    expect(persist).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "widget_timeout",
        applicationId: "app-1",
        provider: "ziina",
        checkoutPath: "inline",
      }),
    );
    expect(track).toHaveBeenCalledWith("widget_timeout", "ziina", { path: "inline", inApp: "none" });
  });
});
