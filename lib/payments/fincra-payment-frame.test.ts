/** @vitest-environment jsdom */

import { describe, expect, it } from "vitest";
import {
  FINCRA_INLINE_SUPPORTS_CONTAINER_MOUNT,
  clearFincraPaymentFrame,
  containFincraFrame,
  isFincraPaymentHistoryState,
  pinFincraOverlayToRect,
  presentFincraResume,
} from "./fincra-payment-frame";

describe("containFincraFrame", () => {
  it("keeps a desktop column between the header and the footer", () => {
    expect(
      containFincraFrame({
        mountTop: 120,
        mountLeft: 280,
        mountWidth: 640,
        mountBottom: 900,
        headerBottom: 72,
        footerTop: 760,
        viewportHeight: 800,
      }),
    ).toEqual({ top: 120, left: 280, width: 640, height: 640 });
  });

  it("clamps a phone frame so the sticky header and footer never cover the form", () => {
    expect(
      containFincraFrame({
        mountTop: 20,
        mountLeft: 0,
        mountWidth: 320,
        mountBottom: 700,
        headerBottom: 88,
        footerTop: 540,
        viewportHeight: 568,
      }),
    ).toEqual({ top: 88, left: 0, width: 320, height: 452 });
  });

  it("shifts with the visual viewport offset", () => {
    expect(
      containFincraFrame({
        mountTop: 100,
        mountLeft: 16,
        mountWidth: 375,
        mountBottom: 800,
        headerBottom: 64,
        footerTop: null,
        viewportHeight: 700,
        viewportOffsetTop: 40,
        viewportOffsetLeft: 0,
      }),
    ).toEqual({ top: 140, left: 16, width: 375, height: 600 });
  });
});

describe("presentFincraResume", () => {
  it("lands a restored inline checkout on the summary and leaves hosted redirect alone", () => {
    expect(presentFincraResume("fincra_inline")).toBe("summary");
    expect(presentFincraResume("fincra_redirect")).toBe("hosted");
    expect(FINCRA_INLINE_SUPPORTS_CONTAINER_MOUNT).toBe(false);
  });
});

describe("fincra payment history marker", () => {
  it("recognises only the payment history entry", () => {
    expect(isFincraPaymentHistoryState({ fincraPayment: true })).toBe(true);
    expect(isFincraPaymentHistoryState({ fincraPayment: false })).toBe(false);
    expect(isFincraPaymentHistoryState(null)).toBe(false);
  });
});

describe("pinFincraOverlayToRect", () => {
  it("sizes the injected overlay to the panel and removes it on close", () => {
    document.body.innerHTML = '<div class="fc--dist--modal"><iframe style="height:900px"></iframe></div>';
    const modal = document.querySelector(".fc--dist--modal");
    if (!(modal instanceof HTMLElement)) throw new Error("missing modal");
    pinFincraOverlayToRect(modal, { top: 88, left: 12, width: 320, height: 480 });
    expect(modal.style.position).toBe("fixed");
    expect(modal.style.top).toBe("88px");
    expect(modal.style.left).toBe("12px");
    expect(modal.style.width).toBe("320px");
    expect(modal.style.height).toBe("480px");
    expect(modal.querySelector("iframe")?.getAttribute("style")).toContain("height: 480px");
    clearFincraPaymentFrame(document);
    expect(document.querySelector(".fc--dist--modal")).toBeNull();
  });

  it("resizes an iframe appended after the empty modal was pinned", () => {
    document.body.innerHTML = '<div class="fc--dist--modal"></div>';
    const modal = document.querySelector(".fc--dist--modal");
    if (!(modal instanceof HTMLElement)) throw new Error("missing modal");
    const rect = { top: 88, left: 12, width: 320, height: 480 };
    pinFincraOverlayToRect(modal, rect);
    const frame = document.createElement("iframe");
    frame.setAttribute("height", String(window.innerHeight));
    modal.appendChild(frame);
    pinFincraOverlayToRect(modal, rect);
    expect(frame.style.height).toBe("480px");
    expect(frame.style.maxHeight).toBe("480px");
    pinFincraOverlayToRect(modal, rect);
    expect(frame.style.height).toBe("480px");
  });
});
