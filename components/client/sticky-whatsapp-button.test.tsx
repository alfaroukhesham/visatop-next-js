/** @vitest-environment jsdom */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SUPPORT_WHATSAPP_URL } from "@/lib/support-contact";

const usePathname = vi.fn(() => "/portal");

vi.mock("next/navigation", () => ({
  usePathname: () => usePathname(),
}));

import { StickyWhatsAppButton } from "./sticky-whatsapp-button";

describe("StickyWhatsAppButton", () => {
  beforeEach(() => {
    usePathname.mockReturnValue("/portal");
  });

  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(window, "matchMedia");
    document.body.replaceChildren();
  });

  const matchCompact = () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: query.includes("1024"),
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => true,
      }),
    });
  };

  it("renders the floating button outside the tourist visa flow", () => {
    for (const path of ["/portal", "/apply/track", "/speak-with-an-expert", "/sign-in"]) {
      usePathname.mockReturnValue(path);
      const { unmount } = render(<StickyWhatsAppButton label="WhatsApp support" />);
      const link = screen.getByRole("link", { name: "WhatsApp support" });
      expect(link).toHaveAttribute("href", SUPPORT_WHATSAPP_URL);
      expect(link).toHaveAttribute("data-whatsapp-fab", "");
      unmount();
    }
  });

  it("hides the button on home, matching main", () => {
    for (const path of ["/", "/apply", "/visa-processing", "/visa-processing/apply"]) {
      usePathname.mockReturnValue(path);
      const { unmount } = render(<StickyWhatsAppButton label="WhatsApp support" />);
      expect(screen.queryByRole("link", { name: "WhatsApp support" })).toBeNull();
      unmount();
    }
  });

  it("renders the floating button on every apply step", () => {
    for (const path of [
      "/apply/start",
      "/apply/applications/app_1",
      "/apply/applications/app_1/extras",
      "/apply/applications/app_1/payment",
      "/apply/applications/app_1/checkout/return",
    ]) {
      usePathname.mockReturnValue(path);
      const { unmount } = render(<StickyWhatsAppButton label="WhatsApp support" />);
      const link = screen.getByRole("link", { name: "WhatsApp support" });
      expect(link).toHaveAttribute("href", SUPPORT_WHATSAPP_URL);
      expect(link).toHaveAttribute("data-whatsapp-fab", "");
      unmount();
    }
  });

  it("docks the apply-route button inside the sticky bar at 1024px and below", async () => {
    matchCompact();
    usePathname.mockReturnValue("/apply/applications/app_1");
    const bar = document.createElement("div");
    bar.setAttribute("data-apply-sticky-cta-portal", "");
    document.body.appendChild(bar);
    render(<StickyWhatsAppButton label="WhatsApp support" />);
    await act(async () => {
      await Promise.resolve();
    });
    const link = screen.getByRole("link", { name: "WhatsApp support" });
    expect(bar.contains(link)).toBe(true);
    expect(link).toHaveAttribute("href", SUPPORT_WHATSAPP_URL);
    expect(link).toHaveAttribute("aria-label", "WhatsApp support");
    expect(link).toHaveAttribute("data-whatsapp-fab-docked", "");
    expect(link.className).toMatch(/\bsize-11\b/);
    expect(link.className).not.toMatch(/\bfixed\b/);
    expect(link.parentElement).toHaveAttribute("data-whatsapp-fab-dock", "");
    expect(link.parentElement?.className).toMatch(/\bpt-2\b/);
  });

  it("keeps a fixed corner button on apply routes when no sticky bar is mounted", async () => {
    matchCompact();
    usePathname.mockReturnValue("/apply/applications/app_1/payment");
    const lane = document.createElement("div");
    lane.setAttribute("data-apply-lane", "");
    document.body.appendChild(lane);
    render(<StickyWhatsAppButton label="WhatsApp support" />);
    await act(async () => {
      await Promise.resolve();
    });
    const link = screen.getByRole("link", { name: "WhatsApp support" });
    expect(lane.contains(link)).toBe(false);
    expect(link.className).toMatch(/\bfixed\b/);
    expect(link.className).toMatch(/right-4/);
  });

  it("keeps the corner button on non-apply routes at 1024px", () => {
    matchCompact();
    usePathname.mockReturnValue("/portal");
    render(<StickyWhatsAppButton label="WhatsApp support" />);
    const link = screen.getByRole("link", { name: "WhatsApp support" });
    expect(link.className).toMatch(/\bfixed\b/);
    expect(link.className).toMatch(/right-4/);
  });

  it("does not reserve a right lane on the apply layout", () => {
    const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
    expect(css).not.toMatch(/\[data-apply-lane\]\s*\{[^}]*padding-right/);
    expect(css).toMatch(/a\[data-whatsapp-fab-docked\]/);
    expect(css).toMatch(
      /html:has\(#draft-payment-section\):has\(\[data-apply-sticky-cta\]\) a\[data-whatsapp-fab\]/,
    );
    expect(css).not.toMatch(
      /html:has\(#draft-payment-section\) a\[data-whatsapp-fab\]:not\(\[data-whatsapp-fab-docked\]\) \{\s*bottom:/,
    );
  });

  it("hides the corner WhatsApp button on the payment step only at 1024px and below", () => {
    const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
    const mobileAt = css.indexOf("@media (max-width: 1024px) {");
    const open = css.indexOf("{", mobileAt);
    let depth = 0;
    let close = -1;
    for (let index = open; index < css.length; index += 1) {
      if (css[index] === "{") depth += 1;
      else if (css[index] === "}") {
        depth -= 1;
        if (depth === 0) {
          close = index;
          break;
        }
      }
    }
    const desktopAt = css.indexOf("@media (min-width: 1025px)");
    const rule = "html:has(#draft-payment-section) a[data-whatsapp-fab]:not([data-whatsapp-fab-docked])";
    const ruleAt = css.indexOf(rule);
    expect(open).toBeGreaterThan(-1);
    expect(close).toBeGreaterThan(ruleAt);
    expect(ruleAt).toBeGreaterThan(open);
    expect(close).toBeLessThan(desktopAt);
    expect(css.slice(ruleAt, css.indexOf("}", ruleAt))).toMatch(/display:\s*none/);
    const inlineAt = css.indexOf("[data-whatsapp-inline]");
    const desktopOpen = css.indexOf("{", desktopAt);
    expect(inlineAt).toBeGreaterThan(desktopOpen);
    expect(css.slice(inlineAt, css.indexOf("}", inlineAt))).toMatch(/display:\s*none/);
  });
});
