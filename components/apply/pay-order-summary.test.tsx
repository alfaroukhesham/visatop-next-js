/** @vitest-environment jsdom */

import { useEffect, type FC, type ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TClientQuotePreview } from "@/lib/apply/checkout-extras-ui";

vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/client/customer-i18n-provider", () => ({
  useCustomerT: () => (key: string) => {
    const copy: Record<string, string> = {
      "payment.orderTitle": "Your order",
      "payment.tripDetailsTitle": "Trip details",
      "extras.recap.insurance": "Travel insurance",
      "extras.recap.added": "Added",
      "extras.recap.notAdded": "Not added",
      "extras.changeExtras": "Change extras",
      "extras.noExtras": "No extras added",
      "extras.arrivalLabel": "Arrival in the UAE",
      "extras.notSet": "Not set",
      "speed.readonly.standard": "Processing: Standard (3 working days)",
      "speed.readonly.fast": "Processing: Fast Track (within 24 hours)",
      "extras.recap.visa": "Visa",
      "extras.recap.fastTrack": "Fast Track processing",
      "extras.recap.total": "Total",
      "extras.locked": "Locked",
      "payment.continueToPayment": "Continue to payment ↓",
      "payment.jumpAnnouncement": "Payment details. Choose how to pay.",
    };
    return copy[key] ?? key;
  },
  useCustomerLocale: () => "en",
}));

import { PayOrderSummary } from "@/components/apply/pay-order-summary";
import {
  PaymentDisplayCurrencyProvider,
  usePaymentDisplayCurrency,
} from "@/components/apply/payment-display-currency";

const SelectedTotal: FC<{ currency: string; text: string }> = ({ currency, text }) => {
  const display = usePaymentDisplayCurrency();
  useEffect(() => {
    display?.setCurrency(currency);
    display?.setTotal({ currency, text });
  }, [display, currency, text]);
  return <span data-testid="currency-ready">{display?.currency ?? ""}</span>;
};

const preview = (): TClientQuotePreview => ({
  currency: "NGN",
  todayUae: "2026-11-26",
  maxTravelDate: "2027-05-26",
  travelDateRequired: false,
  thresholdDays: 4,
  travelDate: "2026-12-05",
  daysUntilTravel: 9,
  recommendFastTrack: false,
  processingSpeed: "standard",
  processingSpeedSource: "customer",
  locked: false,
  travellerCount: 1,
  visaLines: [{ applicationId: "app-1", serviceId: "svc-1", amountMinor: "33245000" }],
  extraLines: [{ key: "travel_insurance", applicationId: "app-1", amountMinor: "2968900" }],
  availableExtras: [
    {
      key: "travel_insurance",
      unitAmountMinor: "2968900",
      travellerCount: 1,
      sumAmountMinor: "2968900",
      selected: true,
      chargeBasis: "per_traveller",
      labelI18n: { en: "Travel insurance" },
      descriptionI18n: {},
      promiseI18n: null,
      termsUrl: null,
    },
  ],
  visaAmountMinor: "33245000",
  extrasAmountMinor: "2968900",
  totalAmountMinor: "36213900",
});

describe("PayOrderSummary", () => {
  afterEach(() => {
    cleanup();
  });

  it("hides only the duplicate lines at lg and keeps processing, arrival, and change extras", () => {
    render(
      <PayOrderSummary applicationId="app-1" visaNames={["14 Days - Single Entry"]} previewOverride={preview()} />,
    );
    const section = screen.getByTestId("pay-order");
    expect(section.className).not.toContain("min-[1025px]:hidden");
    const lines = screen.getByTestId("pay-order-lines");
    expect(lines.className).toContain("min-[1025px]:hidden");
    const card = document.querySelector("[data-testid='pay-order'] .grid");
    expect(card).toBeTruthy();
    expect(card?.className).toMatch(/grid-cols-\[auto_minmax\(0,1fr\)\]/);
    expect(card?.className).toContain("min-[1025px]:max-w-md");
    expect(card?.className).toContain("min-[1025px]:grid-cols-[auto_1fr]");
    expect(screen.getByText("Your order").className).toContain("min-[1025px]:hidden");
    expect(screen.getByText("Trip details").className).toMatch(/hidden/);
    expect(screen.getByText("Trip details").className).toContain("min-[1025px]:inline");
    const total = screen.getByText("Total");
    const totalRow = screen.getByTestId("pay-order-total");
    expect(lines.contains(total)).toBe(false);
    expect(totalRow.contains(total)).toBe(true);
    expect(totalRow.className).toContain("min-[1025px]:hidden");
    expect(totalRow.className).not.toMatch(/(?:^|\s)lg:hidden(?:\s|$)/);
    expect(totalRow.parentElement?.lastElementChild).toBe(totalRow);
    expect(total.className).toMatch(/font-bold/);
    expect(total.className).not.toMatch(/font-semibold|font-heading/);
    const totalAmount = total.nextElementSibling;
    expect(totalAmount?.className).toMatch(/font-bold/);
    expect(totalAmount?.className).not.toMatch(/font-heading/);
    const change = screen.getByRole("link", { name: "Change extras" });
    expect(change.className).toMatch(/inline-flex/);
    expect(change.className).toMatch(/min-h-11/);
    expect(change.className).toContain("min-[1025px]:min-h-0");
    expect(change.className).toContain("min-[1025px]:py-3");
    expect(change.className).toContain("min-[1025px]:-my-3");
    const extrasRow = change.closest("[data-testid='pay-order-extras']")?.querySelector("div");
    expect(extrasRow?.className).toContain("min-[1025px]:min-h-0");
    expect(lines.contains(change)).toBe(false);
    expect(change.parentElement?.textContent).not.toMatch(/NGN/);
    const extras = screen.getByTestId("pay-order-extras");
    expect(extras.contains(change)).toBe(true);
    expect(extras.compareDocumentPosition(totalRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(extras.className).toContain("min-[1025px]:contents");
    expect(extras.textContent).toMatch(/Added/);
    expect(extras.textContent).not.toMatch(/NGN/);
    const insurance = within(lines).getByText(/Travel insurance/);
    expect(insurance.closest("div")?.textContent).toMatch(/NGN/);
    expect(insurance.closest("div")?.textContent).not.toMatch(/Change extras/);
    const speed = screen.getByTestId("processing-speed-line");
    expect(lines.contains(speed)).toBe(false);
    expect(speed.parentElement).toBe(card);
    expect(speed.textContent).toBe("Processing:");
    expect(speed.nextElementSibling?.textContent).toBe("Standard (3 working days)");
    const arrival = screen.getByText("Arrival in the UAE:");
    expect(lines.contains(arrival)).toBe(false);
    expect(arrival.parentElement).toBe(card);
    expect(arrival.className).toMatch(/whitespace-nowrap/);
    expect(arrival.nextElementSibling?.className).toMatch(/text-end/);
  });

  it("puts no extras and change extras on one row", () => {
    const quote = preview();
    quote.extraLines = [];
    render(<PayOrderSummary applicationId="app-1" visaNames={["14 Days - Single Entry"]} previewOverride={quote} />);
    const noExtras = screen.getByText("No extras added");
    const row = noExtras.parentElement;
    expect(row?.className).toMatch(/flex/);
    expect(row?.className).toMatch(/flex-nowrap/);
    expect(row?.className).not.toMatch(/flex-col/);
    expect(row?.contains(screen.getByRole("link", { name: "Change extras" }))).toBe(true);
  });

  it("lists each distinct visa when travellers differ and keeps one line when they match", () => {
    const mixed = preview();
    mixed.travellerCount = 2;
    mixed.visaLines = [
      { applicationId: "app-1", serviceId: "svc-multi", amountMinor: "81400" },
      { applicationId: "app-2", serviceId: "svc-single", amountMinor: "70000" },
    ];
    mixed.visaAmountMinor = "151400";
    mixed.totalAmountMinor = "181090";
    const view = render(
      <PayOrderSummary
        applicationId="app-1"
        visaNames={["30 Days - Multiple Entry", "30 Days - Single Entry"]}
        previewOverride={mixed}
      />,
    );
    const lines = screen.getAllByTestId("mixed-visa-line");
    expect(lines).toHaveLength(2);
    expect(lines[0]?.textContent).toContain("30 Days - Multiple Entry\u00a0×\u00a01");
    expect(lines[1]?.textContent).toContain("30 Days - Single Entry\u00a0×\u00a01");
    expect(lines[0]?.textContent).toMatch(/814\.00/);
    expect(lines[1]?.textContent).toMatch(/700\.00/);
    expect(screen.getByTestId("pay-order-total").textContent).toMatch(/1,810\.90/);
    view.unmount();

    const same = preview();
    same.travellerCount = 2;
    same.visaLines = [
      { applicationId: "app-1", serviceId: "svc-multi", amountMinor: "81400" },
      { applicationId: "app-2", serviceId: "svc-multi", amountMinor: "81400" },
    ];
    same.visaAmountMinor = "162800";
    same.totalAmountMinor = "192490";
    render(
      <PayOrderSummary
        applicationId="app-1"
        visaNames={["30 Days - Multiple Entry", "30 Days - Multiple Entry"]}
        previewOverride={same}
      />,
    );
    expect(screen.queryByTestId("mixed-visa-line")).toBeNull();
    expect(screen.getByTestId("pay-order-lines").textContent).toContain("30 Days - Multiple Entry\u00a0×\u00a02");
    expect(screen.getByTestId("pay-order-total").textContent).toMatch(/1,924\.90/);
  });

  it("keeps the mobile Total when line items are hidden", () => {
    render(
      <PayOrderSummary
        applicationId="app-1"
        visaNames={["14 Days - Single Entry"]}
        previewOverride={preview()}
        showLineItems={false}
      />,
    );
    expect(screen.queryByTestId("pay-order-lines")).toBeNull();
    const total = screen.getByTestId("pay-order-total");
    expect(total.className).toContain("min-[1025px]:hidden");
    expect(total.className).not.toMatch(/(?:^|\s)lg:hidden(?:\s|$)/);
    expect(total).toHaveTextContent("Total");
    expect(total.textContent).toMatch(/362,139\.00/);
  });

  it("shows the selected Ziina currency in the top Total", async () => {
    const view = render(
      <PaymentDisplayCurrencyProvider>
        <SelectedTotal currency="USD" text="USD 250.00" />
        <PayOrderSummary
          applicationId="app-1"
          visaNames={["14 Days - Single Entry"]}
          previewOverride={preview()}
          showLineItems={false}
        />
      </PaymentDisplayCurrencyProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("currency-ready")).toHaveTextContent("USD"));
    const total = await screen.findByText("USD 250.00");
    const row = screen.getByTestId("pay-order-total");
    expect(row).toContainElement(total);
    expect(row.textContent).not.toMatch(/NGN/);
    expect(row.className).toMatch(/min-\[1025px\]:hidden/);
    view.rerender(
      <PaymentDisplayCurrencyProvider>
        <SelectedTotal currency="AED" text="AED 918.00" />
        <PayOrderSummary
          applicationId="app-1"
          visaNames={["14 Days - Single Entry"]}
          previewOverride={preview()}
          showLineItems={false}
        />
      </PaymentDisplayCurrencyProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("currency-ready")).toHaveTextContent("AED"));
    expect(await screen.findByText("AED 918.00")).toBeInTheDocument();
    expect(screen.getByTestId("pay-order-total").textContent).not.toMatch(/NGN|USD/);
  });

  it("scrolls to the payment view from a button that does not submit", () => {
    const matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(max-width: 1024px)" || query === "(prefers-reduced-motion: reduce)",
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal("matchMedia", matchMedia);
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
    document.body.innerHTML = '<div id="payment-view-start"></div><h2 id="payment-details-title" tabindex="-1"></h2>';
    const { unmount } = render(
      <PayOrderSummary applicationId="app-1" visaNames={["14 Days - Single Entry"]} previewOverride={preview()} />,
    );
    const jump = screen.getByTestId("continue-to-payment");
    expect(jump).toHaveAttribute("type", "button");
    expect(jump.textContent).toMatch(/payment/i);
    fireEvent.click(jump);
    expect(scrollIntoView).toHaveBeenCalled();
    expect(document.getElementById("payment-details-title")).toHaveFocus();
    expect(screen.getByTestId("payment-jump-status")).toHaveTextContent(/Payment details/);
    unmount();
    vi.unstubAllGlobals();
  });

  it("keeps the local quote total when the selected currency matches", async () => {
    render(
      <PaymentDisplayCurrencyProvider>
        <SelectedTotal currency="NGN" text="USD 250.00" />
        <PayOrderSummary
          applicationId="app-1"
          visaNames={["14 Days - Single Entry"]}
          previewOverride={preview()}
          showLineItems={false}
        />
      </PaymentDisplayCurrencyProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("currency-ready")).toHaveTextContent("NGN"));
    const row = screen.getByTestId("pay-order-total");
    expect(row.textContent).toMatch(/362,139\.00/);
    expect(row.textContent).not.toMatch(/USD 250\.00/);
  });
});
