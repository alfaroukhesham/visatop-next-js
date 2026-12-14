import { afterEach, describe, expect, it, vi } from "vitest";
import { resetClarityCheckoutTrackingForTests, trackClarityCheckout } from "./clarity-checkout";

afterEach(() => {
  resetClarityCheckoutTrackingForTests();
  vi.unstubAllGlobals();
});

describe("trackClarityCheckout", () => {
  it("sends the event and tags once per state change", () => {
    const calls: unknown[][] = [];
    vi.stubGlobal("window", {
      clarity: (...args: unknown[]) => {
        calls.push(args);
      },
    });

    trackClarityCheckout("checkout_open", "fincra");
    trackClarityCheckout("checkout_open", "fincra");
    trackClarityCheckout("widget_opened", "fincra");
    trackClarityCheckout("3ds_started", "ziina");
    trackClarityCheckout("3ds_finished", "ziina");
    trackClarityCheckout("widget_closed", "ziina");

    expect(calls).toEqual([
      ["event", "checkout_open"],
      ["set", "checkout_event", "checkout_open"],
      ["set", "checkout_provider", "fincra"],
      ["event", "widget_opened"],
      ["set", "checkout_event", "widget_opened"],
      ["set", "checkout_provider", "fincra"],
      ["event", "3ds_started"],
      ["set", "checkout_event", "3ds_started"],
      ["set", "checkout_provider", "ziina"],
      ["event", "3ds_finished"],
      ["set", "checkout_event", "3ds_finished"],
      ["set", "checkout_provider", "ziina"],
      ["event", "widget_closed"],
      ["set", "checkout_event", "widget_closed"],
      ["set", "checkout_provider", "ziina"],
    ]);
  });

  it("does not remember a transition until clarity is available", () => {
    vi.stubGlobal("window", {});
    expect(() => trackClarityCheckout("checkout_open", "fincra")).not.toThrow();
    const calls: unknown[][] = [];
    vi.stubGlobal("window", {
      clarity: (...args: unknown[]) => {
        calls.push(args);
      },
    });
    trackClarityCheckout("checkout_open", "fincra");
    trackClarityCheckout("checkout_open", "fincra");
    expect(calls).toEqual([
      ["event", "checkout_open"],
      ["set", "checkout_event", "checkout_open"],
      ["set", "checkout_provider", "fincra"],
    ]);
  });

  it("records the checkout path and in-app browser without repeating the same state", () => {
    const calls: unknown[][] = [];
    vi.stubGlobal("window", {
      clarity: (...args: unknown[]) => {
        calls.push(args);
      },
    });

    trackClarityCheckout("widget_timeout", "fincra", { path: "inline", inApp: "none" });
    trackClarityCheckout("widget_timeout", "fincra", { path: "inline", inApp: "none" });
    trackClarityCheckout("hosted_redirect", "fincra", { path: "hosted", inApp: "facebook" });

    expect(calls).toEqual([
      ["event", "widget_timeout"],
      ["set", "checkout_event", "widget_timeout"],
      ["set", "checkout_provider", "fincra"],
      ["set", "checkout_path", "inline"],
      ["set", "in_app_browser", "none"],
      ["event", "hosted_redirect"],
      ["set", "checkout_event", "hosted_redirect"],
      ["set", "checkout_provider", "fincra"],
      ["set", "checkout_path", "hosted"],
      ["set", "in_app_browser", "facebook"],
    ]);
  });

  it("tags Google and Android WebView checkouts and records render time", () => {
    const calls: unknown[][] = [];
    vi.stubGlobal("window", {
      clarity: (...args: unknown[]) => {
        calls.push(args);
      },
    });

    trackClarityCheckout("hosted_redirect", "fincra", { path: "hosted", inApp: "google" });
    trackClarityCheckout("widget_rendered", "fincra", {
      path: "inline",
      inApp: "android_webview",
      renderMs: 840.4,
    });

    expect(calls).toEqual([
      ["event", "hosted_redirect"],
      ["set", "checkout_event", "hosted_redirect"],
      ["set", "checkout_provider", "fincra"],
      ["set", "checkout_path", "hosted"],
      ["set", "in_app_browser", "google"],
      ["event", "widget_rendered"],
      ["set", "checkout_event", "widget_rendered"],
      ["set", "checkout_provider", "fincra"],
      ["set", "checkout_path", "inline"],
      ["set", "in_app_browser", "android_webview"],
      ["set", "widget_render_ms", "840"],
    ]);
  });
});
