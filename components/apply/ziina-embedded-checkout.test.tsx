/** @vitest-environment jsdom */

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZIINA_WIDGET_READY_MS } from "@/lib/payments/ziina-embedded";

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

const ZIINA_IFRAME_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation";

const loadIframe = () => {
  act(() => {
    screen.getByTitle("payment.iframeTitle").dispatchEvent(new Event("load"));
  });
};

const advance = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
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

  it("records widget_timeout when the iframe never loads", () => {
    vi.useFakeTimers();
    renderCheckout();
    advance(ZIINA_WIDGET_READY_MS - 1);
    expect(persist).not.toHaveBeenCalledWith(expect.objectContaining({ event: "widget_timeout" }));
    advance(1);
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

  it("records widget_rendered on the first load and does not time out without a message", () => {
    vi.useFakeTimers();
    renderCheckout();
    loadIframe();
    expect(track).toHaveBeenCalledWith(
      "widget_rendered",
      "ziina",
      expect.objectContaining({ path: "inline", inApp: "none", renderMs: expect.any(Number) }),
    );
    expect(persist).toHaveBeenCalledTimes(1);
    expect(persist).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "widget_rendered",
        applicationId: "app-1",
        provider: "ziina",
        inAppBrowser: "none",
        checkoutPath: "inline",
        elapsedMs: expect.any(Number),
      }),
    );
    advance(30_000);
    expect(persist).not.toHaveBeenCalledWith(expect.objectContaining({ event: "widget_timeout" }));
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it("does not fire render or timeout again on a later iframe load", () => {
    vi.useFakeTimers();
    renderCheckout();
    loadIframe();
    persist.mockClear();
    track.mockClear();
    loadIframe();
    advance(30_000);
    expect(persist).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalledWith("widget_rendered", expect.anything(), expect.anything());
    expect(track).not.toHaveBeenCalledWith("widget_timeout", expect.anything(), expect.anything());
  });
});

describe("ZiinaEmbeddedCheckout reload fallback", () => {
  it("hides the reload button after the iframe loads", () => {
    vi.useFakeTimers();
    renderCheckout();
    const iframe = screen.getByTitle("payment.iframeTitle");
    expect(iframe).toHaveAttribute("sandbox", ZIINA_IFRAME_SANDBOX);
    expect(iframe).toHaveAttribute("allow", "payment");
    expect(screen.queryByRole("button", { name: "payment.ziinaReloadForm" })).not.toBeInTheDocument();
    loadIframe();
    advance(ZIINA_WIDGET_READY_MS);
    expect(screen.queryByRole("button", { name: "payment.ziinaReloadForm" })).not.toBeInTheDocument();
  });

  it("shows an outline reload button after the ready timeout when the iframe never loads", () => {
    vi.useFakeTimers();
    renderCheckout();
    advance(ZIINA_WIDGET_READY_MS - 1);
    expect(screen.queryByRole("button", { name: "payment.ziinaReloadForm" })).not.toBeInTheDocument();
    advance(1);
    const reload = screen.getByRole("button", { name: "payment.ziinaReloadForm" });
    expect(reload).toHaveClass("border-border");
    expect(reload).not.toHaveClass("bg-primary");
    loadIframe();
    expect(screen.queryByRole("button", { name: "payment.ziinaReloadForm" })).not.toBeInTheDocument();
  });

  it("announces the stall, reloads with a loading label, and places that block above the frame on small screens", () => {
    vi.useFakeTimers();
    renderCheckout();
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status.textContent).toBe("");
    const frame = screen.getByTitle("payment.iframeTitle");
    const stall = status.parentElement;
    expect(stall).toHaveClass("max-[1024px]:order-1");
    expect(stall).not.toHaveClass("order-1");
    expect(frame).toHaveClass("max-[1024px]:order-2");
    expect(frame).not.toHaveClass("order-2");
    expect(frame.compareDocumentPosition(stall!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    advance(ZIINA_WIDGET_READY_MS);
    expect(status).toHaveTextContent("payment.ziinaStallMessage");
    const reload = screen.getByRole("button", { name: "payment.ziinaReloadForm" });
    expect(status.compareDocumentPosition(reload)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    persist.mockClear();
    act(() => {
      reload.click();
    });
    const reloading = screen.getByRole("button", { name: "payment.ziinaReloading" });
    expect(reloading).toBeDisabled();
    expect(status).toHaveTextContent("payment.ziinaStallMessage");
    advance(ZIINA_WIDGET_READY_MS);
    expect(persist).not.toHaveBeenCalledWith(expect.objectContaining({ event: "widget_timeout" }));
    loadIframe();
    expect(screen.queryByRole("button", { name: "payment.ziinaReloading" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "payment.ziinaReloadForm" })).not.toBeInTheDocument();
    expect(status.textContent).toBe("");
  });

  it("re-enables reload when the reloaded frame is still stalled after 12s", () => {
    vi.useFakeTimers();
    renderCheckout();
    advance(ZIINA_WIDGET_READY_MS);
    const reload = screen.getByRole("button", { name: "payment.ziinaReloadForm" });
    const frame = screen.getByTitle("payment.iframeTitle");
    act(() => {
      reload.click();
      reload.click();
    });
    expect(screen.getByRole("button", { name: "payment.ziinaReloading" })).toBeDisabled();
    expect(screen.getAllByTitle("payment.iframeTitle")).toHaveLength(1);
    expect(screen.getByTitle("payment.iframeTitle")).not.toBe(frame);
    advance(ZIINA_WIDGET_READY_MS);
    const again = screen.getByRole("button", { name: "payment.ziinaReloadForm" });
    expect(again).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("payment.ziinaStallMessage");
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
  });
});
