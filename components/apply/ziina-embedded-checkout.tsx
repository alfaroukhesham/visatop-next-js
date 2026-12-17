"use client";

import { useEffect, useRef, useState, type FC } from "react";
import { flushSync } from "react-dom";
import { ClientButton } from "@/components/client/client-button";
import { useCustomerLocale, useCustomerT } from "@/components/client/customer-i18n-provider";
import { trackClarityCheckout, type TClarityCheckoutContext } from "@/lib/analytics/clarity-checkout";
import { persistCheckoutWidgetEvent } from "@/lib/payments/checkout-widget-event";
import { detectInAppBrowser } from "@/lib/payments/in-app-browser";
import {
  buildZiinaEmbeddedCheckoutSrc,
  parseZiinaCheckoutSignal,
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
  const mountedAtRef = useRef<number | null>(null);
  const renderedRef = useRef(false);
  const reloadingRef = useRef(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [widgetTimedOut, setWidgetTimedOut] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [stallBlank, setStallBlank] = useState(false);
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
    mountedAtRef.current = Date.now();
    readyTimerRef.current = window.setTimeout(() => {
      readyTimerRef.current = null;
      if (renderedRef.current) return;
      setWidgetTimedOut(true);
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
    return () => {
      clearReadyTimer();
    };
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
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

  const onIframeLoad = () => {
    clearReadyTimer();
    reloadingRef.current = false;
    const context = ziinaCheckoutContext();
    trackClarityCheckout("widget_opened", "ziina", context);
    setStallBlank(false);
    setWidgetTimedOut(false);
    setReloading(false);
    if (renderedRef.current) return;
    renderedRef.current = true;
    const elapsedMs = Math.max(0, Date.now() - (mountedAtRef.current ?? Date.now()));
    trackClarityCheckout("widget_rendered", "ziina", { ...context, renderMs: elapsedMs });
    persistCheckoutWidgetEvent({
      event: "widget_rendered",
      applicationId: applicationIdRef.current,
      provider: "ziina",
      inAppBrowser: context.inApp ?? "none",
      checkoutPath: "inline",
      elapsedMs,
    });
  };

  return (
    <div className="mx-auto flex w-full max-w-[450px] flex-col" data-clarity-mask="true">
      <iframe
        key={reloadKey}
        ref={iframeRef}
        id="ziina-checkout"
        title={t("payment.iframeTitle")}
        src={src}
        className={
          confirming
            ? "hidden max-[1024px]:order-2"
            : "h-[820px] w-full border-0 max-[1024px]:order-2"
        }
        allow="payment"
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation"
        onLoad={onIframeLoad}
      />
      <div
        className={
          widgetTimedOut
            ? "mt-3 max-[1024px]:order-1 max-[1024px]:mt-0 max-[1024px]:mb-3"
            : "max-[1024px]:order-1"
        }
      >
        <div role="status" aria-live="polite" className="text-muted-foreground text-sm">
          {widgetTimedOut && !stallBlank ? t("payment.ziinaStallMessage") : ""}
        </div>
        {widgetTimedOut ? (
          <ClientButton
            type="button"
            variant="outline"
            className="mt-3 h-12 w-full"
            disabled={confirming || reloading}
            onClick={() => {
              if (reloadingRef.current) return;
              reloadingRef.current = true;
              setReloading(true);
              setReloadKey((key) => key + 1);
              clearReadyTimer();
              readyTimerRef.current = window.setTimeout(() => {
                readyTimerRef.current = null;
                reloadingRef.current = false;
                flushSync(() => {
                  setReloading(false);
                  setStallBlank(true);
                });
                setStallBlank(false);
              }, ZIINA_WIDGET_READY_MS);
            }}
          >
            {reloading ? t("payment.ziinaReloading") : t("payment.ziinaReloadForm")}
          </ClientButton>
        ) : null}
      </div>
    </div>
  );
};
