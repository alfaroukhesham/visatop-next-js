"use client";

import { useEffect, useRef, useState, type FC } from "react";
import { ClientButton } from "@/components/client/client-button";
import { useCustomerLocale, useCustomerT } from "@/components/client/customer-i18n-provider";
import { trackClarityCheckout, type TClarityCheckoutContext } from "@/lib/analytics/clarity-checkout";
import { persistCheckoutWidgetEvent } from "@/lib/payments/checkout-widget-event";
import { detectInAppBrowser } from "@/lib/payments/in-app-browser";
import {
  buildZiinaEmbeddedCheckoutSrc,
  parseZiinaCheckoutSignal,
  ZIINA_CHECKOUT_ORIGIN,
  ZIINA_WIDGET_READY_MS,
} from "@/lib/payments/ziina-embedded";

interface IZiinaEmbeddedCheckoutProps {
  embeddedUrl: string;
  applicationId: string;
  confirming?: boolean;
  onCompleted: () => void;
  onFailed: () => void;
  onCanceled: () => void;
}

const readInAppBrowser = (): string =>
  detectInAppBrowser(typeof navigator === "undefined" ? null : navigator.userAgent) ?? "none";

const ziinaCheckoutContext = (): TClarityCheckoutContext => ({
  path: "inline",
  inApp: readInAppBrowser(),
});

export const ZiinaEmbeddedCheckout: FC<IZiinaEmbeddedCheckoutProps> = ({
  embeddedUrl,
  applicationId,
  confirming = false,
  onCompleted,
  onFailed,
  onCanceled,
}) => {
  const t = useCustomerT();
  const locale = useCustomerLocale();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const threeDsRef = useRef(false);
  const applicationIdRef = useRef(applicationId);
  const readyTimerRef = useRef<number | null>(null);
  const sawZiinaMessageRef = useRef(false);
  const loadedAtRef = useRef<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const src = buildZiinaEmbeddedCheckoutSrc(embeddedUrl, locale);

  useEffect(() => {
    applicationIdRef.current = applicationId;
  }, [applicationId]);

  const clearReadyTimer = () => {
    if (readyTimerRef.current !== null) {
      window.clearTimeout(readyTimerRef.current);
      readyTimerRef.current = null;
    }
  };

  useEffect(() => {
    trackClarityCheckout("checkout_open", "ziina", ziinaCheckoutContext());
  }, [embeddedUrl]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin === ZIINA_CHECKOUT_ORIGIN && loadedAtRef.current !== null && !sawZiinaMessageRef.current) {
        sawZiinaMessageRef.current = true;
        clearReadyTimer();
        const elapsedMs = Math.max(0, Date.now() - loadedAtRef.current);
        const context = ziinaCheckoutContext();
        trackClarityCheckout("widget_rendered", "ziina", { ...context, renderMs: elapsedMs });
        persistCheckoutWidgetEvent({
          event: "widget_rendered",
          applicationId: applicationIdRef.current,
          provider: "ziina",
          inAppBrowser: context.inApp ?? "none",
          checkoutPath: "inline",
          elapsedMs,
        });
      }
      const signal = parseZiinaCheckoutSignal({
        event,
        expectedSource: iframeRef.current?.contentWindow ?? null,
      });
      if (!signal) return;
      if (signal.kind === "user_action") {
        threeDsRef.current = true;
        trackClarityCheckout("3ds_started", "ziina", ziinaCheckoutContext());
        return;
      }
      if (threeDsRef.current) {
        threeDsRef.current = false;
        trackClarityCheckout("3ds_finished", "ziina", ziinaCheckoutContext());
      }
      if (signal.status === "COMPLETED") onCompleted();
      if (signal.status === "FAILED") onFailed();
      if (signal.status === "CANCELED") {
        trackClarityCheckout("widget_closed", "ziina", ziinaCheckoutContext());
        onCanceled();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onCompleted, onCanceled, onFailed]);

  useEffect(() => {
    return () => {
      if (readyTimerRef.current !== null) {
        window.clearTimeout(readyTimerRef.current);
        readyTimerRef.current = null;
      }
    };
  }, []);

  const onIframeLoad = () => {
    trackClarityCheckout("widget_opened", "ziina", ziinaCheckoutContext());
    clearReadyTimer();
    sawZiinaMessageRef.current = false;
    loadedAtRef.current = Date.now();
    readyTimerRef.current = window.setTimeout(() => {
      readyTimerRef.current = null;
      if (sawZiinaMessageRef.current) return;
      const context = ziinaCheckoutContext();
      trackClarityCheckout("widget_timeout", "ziina", context);
      persistCheckoutWidgetEvent({
        event: "widget_timeout",
        applicationId: applicationIdRef.current,
        provider: "ziina",
        inAppBrowser: context.inApp ?? "none",
        checkoutPath: "inline",
      });
    }, ZIINA_WIDGET_READY_MS);
  };

  return (
    <div className="mx-auto w-full max-w-[450px] space-y-3" data-clarity-mask="true">
      <iframe
        key={reloadKey}
        ref={iframeRef}
        id="ziina-checkout"
        title={t("payment.iframeTitle")}
        src={src}
        className={confirming ? "hidden" : "h-[820px] w-full border-0"}
        allow="payment"
        onLoad={onIframeLoad}
      />
      <ClientButton
        type="button"
        className="h-12 w-full text-lg font-bold"
        disabled={confirming}
        onClick={() => setReloadKey((key) => key + 1)}
      >
        {t("payment.continueFincraPayment")}
      </ClientButton>
    </div>
  );
};
