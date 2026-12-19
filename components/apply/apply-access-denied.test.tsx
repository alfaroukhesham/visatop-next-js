/** @vitest-environment jsdom */

import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CustomerI18nProvider } from "@/components/client/customer-i18n-provider";
import { getEnglishCustomerMessages } from "@/lib/i18n/load-customer-catalog";
import { ApplyAccessDenied, safeApplicationReturnPath } from "./apply-access-denied";

const nav = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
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
  it("shows track and sign-in for a real application opened without its session", () => {
    renderDenied(
      <ApplyAccessDenied access={{ kind: "recover" }} returnPath="/apply/applications/app-1/payment" />,
    );
    expect(screen.getByRole("heading", { name: "Resume or track your application" })).toBeInTheDocument();
    expect(screen.getByTestId("stale-resume-sign-in")).toHaveAttribute(
      "href",
      "/sign-in?callbackUrl=%2Fapply%2Fapplications%2Fapp-1%2Fpayment",
    );
    expect(screen.getByTestId("stale-resume-notice").textContent ?? "").not.toMatch(
      /passport|guest@|AED|paid/i,
    );
    expect(nav.notFound).not.toHaveBeenCalled();
    expect(nav.redirect).not.toHaveBeenCalled();
  });

  it("sends an account application without a session to sign-in", () => {
    expect(() =>
      renderDenied(
        <ApplyAccessDenied
          access={{ kind: "sign_in" }}
          returnPath="/apply/applications/app-1/payment"
        />,
      ),
    ).toThrow("NEXT_REDIRECT:/sign-in?callbackUrl=%2Fapply%2Fapplications%2Fapp-1%2Fpayment");
    expect(nav.redirect).toHaveBeenCalledWith(
      "/sign-in?callbackUrl=%2Fapply%2Fapplications%2Fapp-1%2Fpayment",
    );
  });

  it("keeps an unknown id on the not-found path", () => {
    expect(() =>
      renderDenied(<ApplyAccessDenied access={{ kind: "not_found" }} returnPath="/apply/applications/missing" />),
    ).toThrow("NEXT_NOT_FOUND");
    expect(nav.notFound).toHaveBeenCalled();
  });
});
