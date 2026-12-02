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
});
