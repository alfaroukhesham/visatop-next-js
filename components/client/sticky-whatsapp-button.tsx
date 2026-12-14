"use client";

import { useLayoutEffect, useState, type FC } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { matchTouristVisaFlowWhatsAppStep } from "@/lib/client/tourist-visa-flow-whatsapp";
import { SUPPORT_WHATSAPP_URL } from "@/lib/support-contact";
import { useNarrowViewport } from "@/lib/client/use-narrow-viewport";

/** Same cutoff as the apply sticky bars. */
const APPLY_FAB_DOCK_QUERY = "(max-width: 1024px)";

const STICKY_BAR_SELECTOR = "[data-apply-sticky-cta-portal], [data-extras-sticky]";

interface IStickyWhatsAppButtonProps {
  label: string;
}

interface IStickyWhatsAppAnchorProps {
  label: string;
}

interface IDockedWhatsAppButtonProps {
  label: string;
}

const isApplyRoute = (pathname: string): boolean =>
  pathname === "/apply" || pathname.startsWith("/apply/");

const WhatsAppIcon: FC<{ compact?: boolean }> = ({ compact = false }) => (
  <svg
    aria-hidden
    viewBox="0 0 24 24"
    className={compact ? "size-6 shrink-0 fill-current" : "size-8 shrink-0 fill-current"}
    xmlns="http://www.w3.org/2000/svg"
  >
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.435 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
  </svg>
);

const StickyWhatsAppAnchor: FC<IStickyWhatsAppAnchorProps> = ({ label }) => {
  return (
    <a
      href={SUPPORT_WHATSAPP_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      data-whatsapp-fab=""
      className="fixed z-[2147483646] flex size-14 touch-manipulation items-center justify-center rounded-full text-white shadow-[0_8px_24px_rgba(37,211,102,0.45)] transition-[filter,transform] hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-safe:hover:scale-105 motion-reduce:hover:scale-100 print:hidden right-4 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:right-6 sm:bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
      style={{ backgroundColor: "#25D366" }}
    >
      <WhatsAppIcon />
    </a>
  );
};

/** Compact icon on the physical right, in its own row under the sticky actions. */
const DockedWhatsAppButton: FC<IDockedWhatsAppButtonProps> = ({ label }) => {
  return (
    <div data-whatsapp-fab-dock="" className="flex w-full shrink-0 pt-2">
      <a
        href={SUPPORT_WHATSAPP_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label}
        title={label}
        data-whatsapp-fab=""
        data-whatsapp-fab-docked=""
        className="ml-auto flex size-11 touch-manipulation items-center justify-center rounded-full text-white shadow-[0_8px_24px_rgba(37,211,102,0.45)] print:hidden"
        style={{ backgroundColor: "#25D366" }}
      >
        <WhatsAppIcon compact />
      </a>
    </div>
  );
};

const findApplyFabDock = (): HTMLElement | null => {
  const bars = document.querySelectorAll<HTMLElement>(STICKY_BAR_SELECTOR);
  let dock: HTMLElement | null = null;
  for (const bar of bars) {
    if (bar.hidden) continue;
    if (getComputedStyle(bar).display === "none") continue;
    dock = bar;
    break;
  }
  return dock;
};

export const StickyWhatsAppButton: FC<IStickyWhatsAppButtonProps> = ({ label }) => {
  const pathname = usePathname() ?? "";
  const hideOnHome = matchTouristVisaFlowWhatsAppStep(pathname) === "nationality";
  const compact = useNarrowViewport(APPLY_FAB_DOCK_QUERY);
  const dockApply = compact && isApplyRoute(pathname) && !hideOnHome;
  const [dock, setDock] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (!dockApply) return;
    let cancelled = false;
    const sync = () => {
      if (cancelled) return;
      const next = findApplyFabDock();
      setDock((current) => (current === next ? current : next));
    };
    queueMicrotask(sync);
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [dockApply]);

  if (hideOnHome) return <></>;

  if (dockApply && dock) {
    return createPortal(<DockedWhatsAppButton label={label} />, dock);
  }

  return <StickyWhatsAppAnchor label={label} />;
};
