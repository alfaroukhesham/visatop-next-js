/** @vitest-environment jsdom */

import type { ReactElement } from "react";
import { flushSync } from "react-dom";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerI18nProvider } from "@/components/client/customer-i18n-provider";
import { DEFAULT_APPLY_PRICE_BADGES } from "@/lib/apply/apply-config";
import { writeChooserDraft } from "@/lib/apply/chooser-draft-storage";
import { getEnglishCustomerMessages } from "@/lib/i18n/load-customer-catalog";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

import { StartApplicationForm } from "@/components/apply/start-application-form";

const en = getEnglishCustomerMessages();

const envelope = (data: unknown) => ({
  ok: true,
  status: 200,
  json: async () => ({ ok: true, data, meta: { requestId: "start-form-test" } }),
});

const installMatchMedia = () => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => true,
      }) as MediaQueryList,
  });
};

const wrap = (ui: ReactElement) =>
  render(
    <CustomerI18nProvider locale="en" messages={en} fallback={en}>
      {ui}
    </CustomerI18nProvider>,
  );

const continueButton = () => screen.getByRole("button", { name: (name) => name === "Continue" });

describe("StartApplicationForm travellers continue", () => {
  beforeEach(() => {
    installMatchMedia();
    HTMLElement.prototype.scrollIntoView = () => undefined;
    window.history.replaceState(null, "", "/apply/start?nationality=IN&resume=1");
    sessionStorage.clear();
    writeChooserDraft("IN", {
      displayCurrency: "AED",
      serviceId: "svc_30",
      stay: "15_30",
      entry: "single",
      kind: "adult",
      phase: "results",
      additionalTravelers: [],
      email: "",
      travelDate: "",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo) => {
        const url = String(input);
        if (url.includes("/catalog/nationalities")) {
          return Promise.resolve(envelope({ nationalities: [{ code: "IN", name: "India" }] }));
        }
        if (url.includes("/catalog/services")) {
          return Promise.resolve(
            envelope({
              services: [],
              currency: "AED",
              currencies: [],
              localPricedServiceIds: [],
            }),
          );
        }
        if (url.includes("/catalog/apply-config")) {
          return Promise.resolve(
            envelope({
              badges: DEFAULT_APPLY_PRICE_BADGES,
              partyEnabled: true,
              partyMaxTravelers: 10,
            }),
          );
        }
        if (url.includes("/apply/travel-window")) {
          return Promise.resolve(
            envelope({
              todayUae: "2026-12-17",
              maxTravelDate: "2027-06-17",
              extrasActive: false,
              showTravelDateStep: false,
              travelDateRequired: false,
              fastTrackThresholdDays: 3,
            }),
          );
        }
        if (url.includes("/apply/processing-quote")) {
          return Promise.resolve(
            envelope({
              fastTrackAvailable: false,
              currency: "AED",
              travellerCount: 1,
              fastTrack: null,
            }),
          );
        }
        return Promise.resolve(envelope({}));
      }),
    );
  });

  afterEach(() => {
    cleanup();
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it("does not submit the form or mark #apply-email invalid when Continue is clicked on the travellers step", async () => {
    wrap(<StartApplicationForm initialNationalityCode="IN" nationalityName="India" />);

    const visaContinue = await screen.findByRole("button", { name: (name) => name === "Continue" });
    fireEvent.click(visaContinue);

    const form = document.querySelector("form");
    expect(form).toBeInstanceOf(HTMLFormElement);
    const invalid = vi.fn();
    const submit = vi.fn((event: Event) => event.preventDefault());
    form!.addEventListener("invalid", invalid, true);
    form!.addEventListener("submit", submit);

    const travellerContinue = continueButton();
    expect(travellerContinue).toHaveAttribute("type", "button");
    // A real click commits the React update before the button's default action.
    // jsdom runs that action before Testing Library flushes, so commit here.
    const commitBeforeDefaultAction = () => {
      flushSync(() => undefined);
    };
    window.addEventListener("click", commitBeforeDefaultAction);
    try {
      fireEvent.click(travellerContinue);
    } finally {
      window.removeEventListener("click", commitBeforeDefaultAction);
    }

    expect(submit).not.toHaveBeenCalled();
    expect(invalid).not.toHaveBeenCalled();
    const email = document.getElementById("apply-email");
    expect(email).toBeInstanceOf(HTMLInputElement);
  });
});
