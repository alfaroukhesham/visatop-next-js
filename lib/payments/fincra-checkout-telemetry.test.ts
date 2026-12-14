import { afterEach, describe, expect, it, vi } from "vitest";
import { resetClarityCheckoutTrackingForTests } from "@/lib/analytics/clarity-checkout";
import { sendFunnelBeacon } from "@/lib/analytics/funnel-beacon-client";
import { captureMessage } from "@sentry/nextjs";
import { reportFincraCheckout } from "./fincra-checkout-telemetry";

vi.mock("@/lib/analytics/funnel-beacon-client", () => ({
  sendFunnelBeacon: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => ({
  captureMessage: vi.fn(),
}));

afterEach(() => {
  resetClarityCheckoutTrackingForTests();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const clarityCalls = (): unknown[][] => {
  const calls: unknown[][] = [];
  vi.stubGlobal("window", {
    clarity: (...args: unknown[]) => {
      calls.push(args);
    },
  });
  return calls;
};

describe("reportFincraCheckout", () => {
  it("sends widget_rendered to Clarity and the funnel beacon, not Sentry", async () => {
    const calls = clarityCalls();
    reportFincraCheckout({
      event: "widget_rendered",
      path: "inline",
      inApp: "google",
      applicationId: "app-1",
      elapsedMs: 640,
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(calls).toEqual([
      ["event", "widget_rendered"],
      ["set", "checkout_event", "widget_rendered"],
      ["set", "checkout_provider", "fincra"],
      ["set", "checkout_path", "inline"],
      ["set", "in_app_browser", "google"],
      ["set", "widget_render_ms", "640"],
    ]);
    expect(sendFunnelBeacon).toHaveBeenCalledWith("widget_rendered", {
      applicationId: "app-1",
      provider: "fincra",
      inAppBrowser: "google",
      checkoutPath: "inline",
      elapsedMs: 640,
    });
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it("persists launch failures and still reports them to Sentry", async () => {
    clarityCalls();
    reportFincraCheckout({
      event: "script_failed",
      path: "inline",
      inApp: null,
      applicationId: "app-1",
    });
    await vi.waitFor(() => expect(captureMessage).toHaveBeenCalled());

    expect(sendFunnelBeacon).toHaveBeenCalledWith(
      "script_failed",
      expect.objectContaining({
        applicationId: "app-1",
        provider: "fincra",
        inAppBrowser: "none",
        checkoutPath: "inline",
      }),
    );
    expect(captureMessage).toHaveBeenCalledWith(
      "fincra.checkout.script_failed",
      expect.objectContaining({
        tags: expect.objectContaining({ in_app_browser: "none" }),
      }),
    );
  });

  it("does not persist hosted redirects", async () => {
    clarityCalls();
    reportFincraCheckout({
      event: "hosted_redirect",
      path: "hosted",
      inApp: "android_webview",
      applicationId: "app-1",
    });
    await vi.waitFor(() => expect(captureMessage).toHaveBeenCalled());
    expect(sendFunnelBeacon).not.toHaveBeenCalled();
  });
});
