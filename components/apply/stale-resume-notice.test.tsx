/** @vitest-environment jsdom */

import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { CustomerI18nProvider } from "@/components/client/customer-i18n-provider";
import { getCustomerMessages, getEnglishCustomerMessages } from "@/lib/i18n/load-customer-catalog";
import { SUPPORT_WHATSAPP_URL } from "@/lib/support-contact";
import { StaleResumeNotice } from "./stale-resume-notice";

describe("StaleResumeNotice", () => {
  it("tells the customer to use the latest email and offers WhatsApp", () => {
    const en = getEnglishCustomerMessages();
    render(
      <CustomerI18nProvider locale="en" messages={en} fallback={en}>
        <StaleResumeNotice />
      </CustomerI18nProvider>,
    );
    expect(screen.getByRole("heading", { name: "This application continues in your latest email link" })).toBeInTheDocument();
    const link = screen.getByTestId("stale-resume-whatsapp");
    expect(link).toHaveAttribute("href", SUPPORT_WHATSAPP_URL);
    expect(link).toHaveTextContent("Chat on WhatsApp");
  });

  it("uses the Arabic catalog", () => {
    const ar = getCustomerMessages("ar");
    const en = getEnglishCustomerMessages();
    render(
      <CustomerI18nProvider locale="ar" messages={ar} fallback={en}>
        <StaleResumeNotice />
      </CustomerI18nProvider>,
    );
    expect(screen.getByRole("heading", { name: "يتابع هذا الطلب من رابط البريد الإلكتروني الأخير" })).toBeInTheDocument();
  });

  it("tells a paid application to view status and keeps WhatsApp secondary", () => {
    const en = getEnglishCustomerMessages();
    render(
      <CustomerI18nProvider locale="en" messages={en} fallback={en}>
        <StaleResumeNotice reason="paid" />
      </CustomerI18nProvider>,
    );
    expect(screen.getByRole("heading", { name: "This application is already paid" })).toBeInTheDocument();
    const status = screen.getByRole("link", { name: "View status" });
    expect(status).toHaveAttribute("href", "/apply/track");
    expect(status.className).toContain("[@media(max-width:1024px)]:min-h-11");
    expect(status.className).not.toContain("max-lg:");
    expect(screen.getByTestId("stale-resume-whatsapp")).toHaveAttribute("href", SUPPORT_WHATSAPP_URL);
  });
});
