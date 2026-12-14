"use client";

import { useEffect, useRef, type FC, type ReactNode } from "react";
import { ClientButton } from "@/components/client/client-button";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import {
  clearFincraPaymentFrame,
  containFincraFrame,
  FINCRA_OVERLAY_SELECTOR,
  fincraPaymentHistoryState,
  isFincraPaymentHistoryState,
  pinFincraOverlayToRect,
} from "@/lib/payments/fincra-payment-frame";

interface IFincraPaymentPanelProps {
  children: ReactNode;
  onClose: () => void;
}

const readBox = (selector: string): DOMRect | null => {
  const node = document.querySelector(selector);
  return node instanceof HTMLElement ? node.getBoundingClientRect() : null;
};

/**
 * Live panel count. StrictMode runs the history effect, cleans it up, then runs it again
 * on the same instance, and Try again mounts a replacement before that cleanup's
 * microtask. A cleanup pops only when it still owns the entry and no panel is mounted.
 */
let fincraPaymentPanelsMounted = 0;

export const FincraPaymentPanel: FC<IFincraPaymentPanelProps> = ({ children, onClose }) => {
  const t = useCustomerT();
  const onCloseRef = useRef(onClose);
  const panelRef = useRef<HTMLElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    panelRef.current?.scrollIntoView?.({
      block: "start",
      behavior: reduce ? "auto" : "smooth",
    });
    document.querySelector<HTMLElement>("[data-fincra-payment-cancel]")?.focus({ preventScroll: true });
    return () => {
      previousFocus?.focus();
    };
  }, []);

  useEffect(() => {
    fincraPaymentPanelsMounted += 1;
    const ownsEntry = !isFincraPaymentHistoryState(window.history.state);
    if (ownsEntry) {
      const previous = window.history.state;
      const base = previous && typeof previous === "object" ? previous : {};
      window.history.pushState({ ...base, ...fincraPaymentHistoryState() }, "");
    }
    let closedByPop = false;
    const onPop = () => {
      closedByPop = true;
      onCloseRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      fincraPaymentPanelsMounted -= 1;
      window.removeEventListener("popstate", onPop);
      if (closedByPop) return;
      queueMicrotask(() => {
        if (fincraPaymentPanelsMounted > 0) return;
        if (!isFincraPaymentHistoryState(window.history.state)) return;
        window.history.back();
      });
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      const mount = mountRef.current;
      if (!mount) return;
      const mountBox = mount.getBoundingClientRect();
      const header =
        readBox("[data-wp-shell='header']") ?? readBox("header");
      const footer = readBox("[data-wp-shell='footer']") ?? readBox("footer");
      const viewport = window.visualViewport;
      const viewportHeight = viewport?.height ?? window.innerHeight;
      const footerTop =
        footer && footer.top < (window.innerHeight || viewportHeight) ? footer.top : null;
      const rect = containFincraFrame({
        mountTop: mountBox.top,
        mountLeft: mountBox.left,
        mountWidth: mountBox.width,
        mountBottom: mountBox.bottom,
        headerBottom: header?.bottom ?? 0,
        footerTop,
        viewportHeight,
        viewportOffsetTop: viewport?.offsetTop ?? 0,
        viewportOffsetLeft: viewport?.offsetLeft ?? 0,
      });
      document.querySelectorAll(FINCRA_OVERLAY_SELECTOR).forEach((node) => {
        if (node instanceof HTMLElement) pinFincraOverlayToRect(node, rect);
      });
    };
    sync();
    const viewport = window.visualViewport;
    window.addEventListener("resize", sync);
    window.addEventListener("scroll", sync, true);
    viewport?.addEventListener("resize", sync);
    viewport?.addEventListener("scroll", sync);
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style"],
    });
    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("scroll", sync, true);
      viewport?.removeEventListener("resize", sync);
      viewport?.removeEventListener("scroll", sync);
      observer.disconnect();
      clearFincraPaymentFrame(document);
    };
  }, []);

  return (
    <section
      ref={panelRef}
      data-fincra-payment-panel=""
      aria-labelledby="fincra-secure-payment-title"
      className="bg-background flex w-full min-w-0 flex-col"
      style={{
        height:
          "calc(100dvh - var(--wp-shell-header-height, 0px) - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))",
      }}
    >
      <div className="border-border flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2 ps-[max(1rem,env(safe-area-inset-left,0px))] pe-[max(1rem,env(safe-area-inset-right,0px))]">
        <p id="fincra-secure-payment-title" className="text-foreground text-sm font-semibold">
          {t("payment.securePayment")}
        </p>
        <ClientButton
          type="button"
          variant="outline"
          brand="white"
          className="h-9 min-h-9 px-3"
          data-fincra-payment-cancel=""
          onClick={() => onCloseRef.current()}
        >
          {t("payment.cancelPayment")}
        </ClientButton>
      </div>
      <div ref={mountRef} data-fincra-payment-mount="" className="relative min-h-0 flex-1 overflow-hidden">
        {children}
      </div>
    </section>
  );
};
