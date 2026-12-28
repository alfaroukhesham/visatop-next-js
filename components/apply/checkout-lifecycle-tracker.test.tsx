/** @vitest-environment jsdom */

import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CheckoutLifecycleTracker } from "@/components/apply/checkout-lifecycle-tracker";
import { resetCheckoutLifecycleForTests } from "@/lib/analytics/checkout-lifecycle-client";

const beaconNames = (): string[] =>
  (fetch as ReturnType<typeof vi.fn>).mock.calls.map((call) => {
    const body = JSON.parse(String(call[1]?.body ?? "{}")) as { eventName?: string };
    return body.eventName ?? "";
  });

const dispatchPageTransition = (type: "pagehide" | "pageshow", persisted: boolean): void => {
  const event = new Event(type) as PageTransitionEvent;
  Object.defineProperty(event, "persisted", { value: persisted });
  window.dispatchEvent(event);
};

describe("CheckoutLifecycleTracker", () => {
  beforeEach(() => {
    resetCheckoutLifecycleForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    resetCheckoutLifecycleForTests();
  });

  it("emits checkout_closed after a persisted pagehide and bfcache pageshow restore", () => {
    render(<CheckoutLifecycleTracker applicationId="app-1" />);
    dispatchPageTransition("pagehide", true);
    expect(beaconNames()).toContain("checkout_left");
    dispatchPageTransition("pageshow", true);
    dispatchPageTransition("pagehide", false);
    expect(beaconNames().filter((name) => name === "checkout_closed")).toHaveLength(1);
  });
});
