"use client";

import { useRef, type FC, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { APPLY_STICKY_CTA_MEDIA_QUERY } from "@/components/apply/apply-ready-continue";
import { useStickyCtaHeight } from "@/components/apply/use-sticky-cta-height";
import { useNarrowViewport } from "@/lib/client/use-narrow-viewport";

interface IApplyCompactStickySlotProps {
  inline: ReactNode;
  sticky: ReactNode;
  /** When false, keep the inline actions even on a narrow screen. */
  pin?: boolean;
}

const portalTarget = (): HTMLElement =>
  document.querySelector<HTMLElement>("[data-ui='client']") ?? document.body;

/** Inline actions on desktop. At 1024px and below, the same actions sit in the sticky bar. */
export const ApplyCompactStickySlot: FC<IApplyCompactStickySlotProps> = ({ inline, sticky, pin = true }) => {
  const compact = useNarrowViewport(APPLY_STICKY_CTA_MEDIA_QUERY);
  const pinned = pin && compact;
  const portalRef = useRef<HTMLDivElement>(null);
  useStickyCtaHeight(portalRef, pinned);

  if (!pinned || typeof document === "undefined") return <>{inline}</>;

  return (
    <>
      <div
        aria-hidden
        data-apply-sticky-cta-spacer=""
        style={{ height: "var(--apply-sticky-cta-height, calc(5.5rem + env(safe-area-inset-bottom, 0px)))" }}
      />
      {createPortal(
        <div
          ref={portalRef}
          data-apply-sticky-cta=""
          data-apply-sticky-cta-portal=""
          className="border-border bg-background/95 border-t px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] backdrop-blur-md"
          style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 30 }}
        >
          <div className="mx-auto w-full max-w-4xl">{sticky}</div>
        </div>,
        portalTarget(),
      )}
    </>
  );
};
