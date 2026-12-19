/** @vitest-environment jsdom */

import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CustomerI18nProvider } from "@/components/client/customer-i18n-provider";
import { getEnglishCustomerMessages } from "@/lib/i18n/load-customer-catalog";
import { ApplyAccessDenied, safeApplicationReturnPath } from "./apply-access-denied";

const nav = vi.hoisted(() => ({
  notFound: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: nav.notFound,
  redirect: nav.redirect,
}));

const renderDenied = (ui: ReactNode) => {
  const en = getEnglishCustomerMessages();
  return render(
    <CustomerI18nProvider locale="en" messages={en} fallback={en}>
      {ui}
    </CustomerI18nProvider>,
  );
};

const visibleRecovery = () => ({
  reason: screen.getByTestId("stale-resume-notice").getAttribute("data-reason"),
  heading: screen.getByRole("heading").textContent,
  body: screen.getByText(/without the saved session/).textContent,
});

describe("safeApplicationReturnPath", () => {
  it("keeps application paths and rejects off-site targets", () => {
    expect(safeApplicationReturnPath("/apply/applications/app-1/payment")).toBe(
      "/apply/applications/app-1/payment",
    );
    expect(safeApplicationReturnPath("https://evil.example/apply/applications/app-1")).toBe(
      "/apply/track",
    );
    expect(safeApplicationReturnPath("//evil.example/apply/applications/app-1")).toBe("/apply/track");
  });
});

describe("ApplyAccessDenied", () => {
  it("shows the same track and sign-in screen for a known path and an unknown id", () => {
    const first = renderDenied(
      <ApplyAccessDenied returnPath="/apply/applications/app-1/payment" />,
    );
    const known = visibleRecovery();
    expect(known).toEqual({
      reason: "session",
      heading: "Resume or track your application",
      body: expect.stringMatching(/without the saved session/),
    });
    expect(screen.getByTestId("stale-resume-track")).toHaveAttribute("href", "/apply/track");
    expect(screen.getByTestId("stale-resume-sign-in")).toHaveAttribute(
      "href",
      "/sign-in?callbackUrl=%2Fapply%2Fapplications%2Fapp-1%2Fpayment",
    );
    expect(screen.getByTestId("stale-resume-notice").textContent ?? "").not.toMatch(
      /passport|guest@|AED|paid/i,
    );
    first.unmount();

    renderDenied(<ApplyAccessDenied returnPath="/apply/applications/missing-id/submitted" />);
    expect(visibleRecovery()).toEqual(known);
    expect(nav.notFound).not.toHaveBeenCalled();
    expect(nav.redirect).not.toHaveBeenCalled();
  });
});
