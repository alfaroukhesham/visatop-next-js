"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FC } from "react";
import { Loader2 } from "lucide-react";
import { ClientButton } from "@/components/client/client-button";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import { apiHref } from "@/lib/app-href";
import { CheckoutErrorAlert } from "@/components/apply/checkout-error-alert";
import { trackClarityCheckout } from "@/lib/analytics/clarity-checkout";
import { CheckoutWaitProgress } from "@/components/apply/checkout-wait-progress";
import { FincraHostedFallback } from "@/components/apply/fincra-hosted-fallback";
import { checkoutErrorToUserMessage } from "@/lib/payments/checkout-client-messages";
import { reportFincraCheckout, type TFincraCheckoutReportEvent } from "@/lib/payments/fincra-checkout-telemetry";
import {
  decideFincraInlineWatchdog,
  FINCRA_INLINE_WATCHDOG_POLL_MS,
  isFincraInlineFramePainted,
} from "@/lib/payments/fincra-inline-watchdog";
import { decideFincraInlineResume } from "@/lib/payments/fincra-inline-launch";
import { detectInAppBrowser, type TInAppBrowser } from "@/lib/payments/in-app-browser";
import {
  claimFincraInlineReference,
  hasFincraInlineReferenceBeenOpened,
  initializeFincraInlineCheckout,
  loadFincraInlineScript,
  releaseFincraInlineLaunch,
  type TFincraInlineCheckoutData,
} from "@/lib/payments/fincra-inline";

/** Live checkouts. StrictMode's extra cleanup must not drop an in-flight session. */
let fincraInlineCheckoutsMounted = 0;

type TCheckoutPostResult =
  | TFincraInlineCheckoutData
  | { provider?: string; mode?: string; redirectUrl?: string };

/** One POST per open reference. StrictMode remounts share it instead of firing another. */
const fincraRotateRequests = new Map<string, Promise<TCheckoutPostResult>>();

interface IFincraInlineCheckoutProps {
  checkout: TFincraInlineCheckoutData;
  applicationId: string;
  confirming?: boolean;
  /** Restored open session (reload / return). Rotate to a new attempt instead of relaunching this reference. */
  resume?: boolean;
  onCompleted: () => void;
  onClosed: () => void;
  /** True while the payment window failed to open, so the card can drop the duplicate instruction. */
  onLaunchFailedChange?: (failed: boolean) => void;
  onSession?: (checkout: TFincraInlineCheckoutData) => void;
  onHostedRedirect: (redirectUrl: string) => void;
  onError: (message: string) => void;
}

const subscribeInAppBrowser = () => () => undefined;

const readInAppBrowser = (): TInAppBrowser | null =>
  detectInAppBrowser(typeof navigator === "undefined" ? null : navigator.userAgent);

const readInAppBrowserOnServer = (): null => null;

const parseCheckoutEnvelope = (
  raw: string,
): {
  ok?: boolean;
  data?: TFincraInlineCheckoutData | { provider?: string; mode?: string; redirectUrl?: string };
  error?: { code?: string; message?: string; details?: { reason?: string } };
} => {
  try {
    return raw ? (JSON.parse(raw) as ReturnType<typeof parseCheckoutEnvelope>) : {};
  } catch {
    return {};
  }
};

export const FincraInlineCheckout: FC<IFincraInlineCheckoutProps> = ({
  checkout,
  applicationId,
  confirming = false,
  resume = false,
  onCompleted,
  onClosed,
  onLaunchFailedChange,
  onSession,
  onHostedRedirect,
  onError,
}) => {
  const t = useCustomerT();
  const checkoutRef = useRef(checkout);
  const applicationIdRef = useRef(applicationId);
  const onCompletedRef = useRef(onCompleted);
  const onClosedRef = useRef(onClosed);
  const onLaunchFailedChangeRef = useRef(onLaunchFailedChange);
  const onSessionRef = useRef(onSession);
  const onHostedRedirectRef = useRef(onHostedRedirect);
  const onErrorRef = useRef(onError);
  const tRef = useRef(t);
  const fallingBackRef = useRef(false);
  const widgetOpenRef = useRef(false);
  const refreshingRef = useRef(false);
  const resumeStartedRef = useRef(false);
  const watchdogRef = useRef<number | null>(null);
  const launchGenerationRef = useRef(0);
  const rescueShownRef = useRef(false);
  const unmountedRef = useRef(false);
  const widgetRenderedRef = useRef(false);
  const watchdogStartedAtRef = useRef(0);
  const inAppBrowser = useSyncExternalStore(subscribeInAppBrowser, readInAppBrowser, readInAppBrowserOnServer);
  const [preparing, setPreparing] = useState(() => !hasFincraInlineReferenceBeenOpened(checkout.reference));
  const [widgetOpen, setWidgetOpen] = useState(false);
  const [closed, setClosed] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [rescue, setRescue] = useState(false);
  if (confirming && (launchError !== null || rescue)) {
    if (launchError !== null) setLaunchError(null);
    if (rescue) setRescue(false);
  }

  checkoutRef.current = checkout;
  applicationIdRef.current = applicationId;
  onCompletedRef.current = onCompleted;
  onClosedRef.current = onClosed;
  onLaunchFailedChangeRef.current = onLaunchFailedChange;
  onSessionRef.current = onSession;
  onHostedRedirectRef.current = onHostedRedirect;
  onErrorRef.current = onError;
  tRef.current = t;

  const clearWatchdog = useCallback(() => {
    if (watchdogRef.current !== null) {
      window.clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
  }, []);

  const showRescueRef = useRef<(event: TFincraCheckoutReportEvent) => void>(() => undefined);
  showRescueRef.current = (event) => {
    if (unmountedRef.current || rescueShownRef.current) return;
    rescueShownRef.current = true;
    clearWatchdog();
    launchGenerationRef.current += 1;
    releaseFincraInlineLaunch();
    widgetOpenRef.current = false;
    setWidgetOpen(false);
    setPreparing(false);
    setClosed(false);
    setRescue(true);
    reportFincraCheckout({
      event,
      path: "inline",
      inApp: detectInAppBrowser(typeof navigator === "undefined" ? null : navigator.userAgent),
      applicationId: applicationIdRef.current,
    });
  };

  const reportWidgetRenderedRef = useRef<(elapsedMs: number) => void>(() => undefined);
  reportWidgetRenderedRef.current = (elapsedMs) => {
    if (unmountedRef.current || widgetRenderedRef.current) return;
    widgetRenderedRef.current = true;
    reportFincraCheckout({
      event: "widget_rendered",
      path: "inline",
      inApp: detectInAppBrowser(typeof navigator === "undefined" ? null : navigator.userAgent),
      applicationId: applicationIdRef.current,
      elapsedMs,
    });
  };

  const armWatchdog = useCallback(
    (generation: number, startedAt: number) => {
      clearWatchdog();
      watchdogStartedAtRef.current = startedAt;
      const tick = () => {
        if (unmountedRef.current || generation !== launchGenerationRef.current) return;
        const painted = typeof document !== "undefined" && isFincraInlineFramePainted(document);
        const decision = decideFincraInlineWatchdog({
          elapsedMs: Date.now() - startedAt,
          painted,
        });
        if (unmountedRef.current || generation !== launchGenerationRef.current) return;
        if (decision === "ready") {
          clearWatchdog();
          reportWidgetRenderedRef.current(Math.max(0, Date.now() - startedAt));
          return;
        }
        if (decision === "timeout") {
          showRescueRef.current("widget_timeout");
          return;
        }
        if (unmountedRef.current || generation !== launchGenerationRef.current) return;
        watchdogRef.current = window.setTimeout(tick, FINCRA_INLINE_WATCHDOG_POLL_MS);
      };
      watchdogRef.current = window.setTimeout(tick, FINCRA_INLINE_WATCHDOG_POLL_MS);
    },
    [clearWatchdog],
  );

  const postCheckout = useCallback(async (fincraMode?: "hosted") => {
    const res = await fetch(apiHref("/checkout"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        applicationId: applicationIdRef.current,
        termsAccepted: true,
        ...(fincraMode ? { fincraMode } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const raw = await res.text();
    const envelope = parseCheckoutEnvelope(raw);
    if (!res.ok || !envelope.ok || !envelope.data) {
      throw new Error(checkoutErrorToUserMessage(envelope.error, tRef.current));
    }
    return envelope.data as TFincraInlineCheckoutData | { provider?: string; mode?: string; redirectUrl?: string };
  }, []);

  const fallbackToHosted = useCallback(async () => {
    if (fallingBackRef.current) return;
    fallingBackRef.current = true;
    setPreparing(true);
    try {
      const data = await postCheckout("hosted");
      if ("mode" in data && data.mode === "paid") {
        onCompletedRef.current();
        return;
      }
      const redirectUrl = "redirectUrl" in data ? data.redirectUrl : undefined;
      if (!redirectUrl) {
        throw new Error(tRef.current("checkout.errors.failedDot"));
      }
      onHostedRedirectRef.current(redirectUrl);
    } catch (err: unknown) {
      fallingBackRef.current = false;
      setPreparing(false);
      widgetOpenRef.current = false;
      setWidgetOpen(false);
      setRescue(true);
      reportFincraCheckout({
        event: "widget_launch_failed",
        path: "hosted",
        inApp: detectInAppBrowser(typeof navigator === "undefined" ? null : navigator.userAgent),
        applicationId: applicationIdRef.current,
      });
      onErrorRef.current(err instanceof Error ? err.message : tRef.current("checkout.errors.failedDot"));
    }
  }, [postCheckout]);

  const openPopup = useCallback(async () => {
    if (widgetOpenRef.current) return;
    const generation = launchGenerationRef.current + 1;
    launchGenerationRef.current = generation;
    rescueShownRef.current = false;
    widgetRenderedRef.current = false;
    setPreparing(true);
    setClosed(false);
    setLaunchError(null);
    setRescue(false);
    armWatchdog(generation, Date.now());
    let settled = false;
    const stillCurrent = () => generation === launchGenerationRef.current;
    try {
      const api = await loadFincraInlineScript();
      if (!stillCurrent()) return;
      const outcome = await initializeFincraInlineCheckout(api, checkoutRef.current, {
        onSuccess: () => {
          if (!stillCurrent()) return;
          settled = true;
          clearWatchdog();
          widgetOpenRef.current = false;
          setWidgetOpen(false);
          setPreparing(false);
          onCompletedRef.current();
        },
        onClose: () => {
          if (!stillCurrent()) return;
          settled = true;
          clearWatchdog();
          widgetOpenRef.current = false;
          setWidgetOpen(false);
          setPreparing(false);
          setClosed(true);
          trackClarityCheckout("widget_closed", "fincra");
          onClosedRef.current();
        },
      });
      if (!stillCurrent()) return;
      if (settled) {
        clearWatchdog();
        setPreparing(false);
        return;
      }
      if (!outcome.ok) {
        if (outcome.failure !== "already_open") {
          showRescueRef.current(outcome.failure === "null_widget" ? "widget_launch_failed" : "script_failed");
        } else {
          clearWatchdog();
          setPreparing(false);
        }
        return;
      }
      widgetOpenRef.current = true;
      setWidgetOpen(true);
      setPreparing(false);
      trackClarityCheckout("widget_opened", "fincra", {
        path: "inline",
        inApp: detectInAppBrowser(navigator.userAgent) ?? "none",
      });
      if (typeof document !== "undefined" && isFincraInlineFramePainted(document)) {
        clearWatchdog();
        reportWidgetRenderedRef.current(Math.max(0, Date.now() - watchdogStartedAtRef.current));
      }
    } catch {
      if (!stillCurrent()) return;
      showRescueRef.current("script_failed");
    }
  }, [armWatchdog, clearWatchdog]);

  const refreshAndOpen = useCallback(async () => {
    if (widgetOpenRef.current || preparing || refreshingRef.current) return;
    refreshingRef.current = true;
    setPreparing(true);
    setClosed(false);
    setLaunchError(null);
    try {
      const data = await postCheckout();
      if ("mode" in data && data.mode === "paid") {
        onCompletedRef.current();
        return;
      }
      if ("mode" in data && data.mode === "hosted" && "redirectUrl" in data && data.redirectUrl) {
        onHostedRedirectRef.current(data.redirectUrl);
        return;
      }
      if (!("mode" in data) || data.mode !== "inline" || !("reference" in data) || !data.reference) {
        throw new Error(tRef.current("checkout.errors.failedDot"));
      }
      const next = data as TFincraInlineCheckoutData;
      checkoutRef.current = next;
      if (onSessionRef.current) {
        onSessionRef.current(next);
        return;
      }
      await openPopup();
    } catch (err: unknown) {
      setPreparing(false);
      onErrorRef.current(err instanceof Error ? err.message : tRef.current("checkout.errors.failedDot"));
    } finally {
      refreshingRef.current = false;
    }
  }, [openPopup, postCheckout, preparing]);

  const openPopupRef = useRef(openPopup);
  openPopupRef.current = openPopup;
  const postCheckoutRef = useRef(postCheckout);
  postCheckoutRef.current = postCheckout;
  const fallbackToHostedRef = useRef(fallbackToHosted);
  fallbackToHostedRef.current = fallbackToHosted;
  const aliveRef = useRef(true);
  const rotateWaiterRef = useRef(0);
  const launchedHereRef = useRef<string | null>(null);

  useEffect(() => {
    trackClarityCheckout("checkout_open", "fincra");
  }, [checkout.reference]);

  useEffect(() => {
    onLaunchFailedChangeRef.current?.(launchError !== null || rescue);
  }, [launchError, rescue]);

  useEffect(() => {
    fincraInlineCheckoutsMounted += 1;
    aliveRef.current = true;
    unmountedRef.current = false;
    return () => {
      aliveRef.current = false;
      unmountedRef.current = true;
      fincraInlineCheckoutsMounted -= 1;
      queueMicrotask(() => {
        if (fincraInlineCheckoutsMounted > 0) return;
        launchGenerationRef.current += 1;
        onLaunchFailedChangeRef.current?.(false);
        if (watchdogRef.current !== null) window.clearTimeout(watchdogRef.current);
        releaseFincraInlineLaunch();
      });
    };
  }, []);

  useEffect(() => {
    const inApp = detectInAppBrowser(typeof navigator === "undefined" ? null : navigator.userAgent);
    if (inApp) {
      if (resumeStartedRef.current || widgetOpenRef.current) return;
      resumeStartedRef.current = true;
      void fallbackToHostedRef.current();
      return;
    }
    const action = decideFincraInlineResume({
      restoredOpenSession: resume,
      referenceAlreadyLaunched: hasFincraInlineReferenceBeenOpened(checkout.reference),
    });
    if (action === "rotate") {
      if (widgetOpenRef.current || launchedHereRef.current === checkout.reference) return;
      const attempt = checkout.reference;
      const waiter = rotateWaiterRef.current + 1;
      rotateWaiterRef.current = waiter;
      let request = fincraRotateRequests.get(attempt);
      if (!request) {
        request = postCheckoutRef.current();
        fincraRotateRequests.set(attempt, request);
        void request.finally(() => {
          if (fincraRotateRequests.get(attempt) === request) fincraRotateRequests.delete(attempt);
        });
      }
      const pending = request;
      const rotate = async () => {
        setPreparing(true);
        setClosed(false);
        setLaunchError(null);
        try {
          const data = await pending;
          if (!aliveRef.current || rotateWaiterRef.current !== waiter) return;
          if ("mode" in data && data.mode === "paid") {
            onCompletedRef.current();
            return;
          }
          if ("mode" in data && data.mode === "hosted" && "redirectUrl" in data && data.redirectUrl) {
            onHostedRedirectRef.current(data.redirectUrl);
            return;
          }
          if (!("mode" in data) || data.mode !== "inline" || !("reference" in data) || !data.reference) {
            throw new Error(tRef.current("checkout.errors.failedDot"));
          }
          const next = data as TFincraInlineCheckoutData;
          if (next.reference === checkoutRef.current.reference || !onSessionRef.current) {
            setPreparing(false);
            setLaunchError(tRef.current("payment.fincraLaunchFailed"));
            return;
          }
          checkoutRef.current = next;
          onSessionRef.current(next);
        } catch (err: unknown) {
          if (!aliveRef.current || rotateWaiterRef.current !== waiter) return;
          setPreparing(false);
          setLaunchError(err instanceof Error ? err.message : tRef.current("payment.fincraLaunchFailed"));
        }
      };
      void rotate();
      return;
    }
    if (launchedHereRef.current === checkout.reference) return;
    if (!claimFincraInlineReference(checkout.reference)) {
      return;
    }
    launchedHereRef.current = checkout.reference;
    void openPopupRef.current();
  }, [checkout.reference, resume]);

  const busy = preparing || widgetOpen || confirming;

  return (
    <div className="w-full space-y-3" data-clarity-mask="true">
      {launchError && !confirming ? (
        <div className="w-full text-start">
          <CheckoutErrorAlert message={launchError} />
        </div>
      ) : null}
      {confirming ? null : (
        <div className="mx-auto w-full max-w-[450px]">
          <div
            className={
              launchError
                ? "flex flex-col items-center justify-center gap-4 px-4 py-4"
                : "flex min-h-[220px] flex-col items-center justify-center gap-4 px-4 py-8"
            }
          >
            {rescue ? (
              <FincraHostedFallback
                variant="watchdog"
                continuing={preparing}
                onContinue={() => void fallbackToHosted()}
              />
            ) : preparing ? (
              <div className="w-full space-y-3">
                <p className="text-muted-foreground text-center text-sm" role="status">
                  <Loader2 className="mr-2 inline size-4 animate-spin" />
                  {inAppBrowser ? t("payment.fincraOpeningHosted") : t("payment.preparingCheckout")}
                </p>
                <CheckoutWaitProgress active label={t("payment.fincraStillPreparing")} />
              </div>
            ) : (
              <div className="w-full space-y-3 text-center">
                {launchError ? null : (
                  <p className="text-muted-foreground text-sm">
                    {closed ? t("payment.fincraWindowClosed") : t("payment.completeInWidget")}
                  </p>
                )}
                <ClientButton
                  type="button"
                  className="h-12 w-full text-lg font-bold"
                  disabled={busy}
                  onClick={() => void refreshAndOpen()}
                >
                  {t("payment.continueFincraPayment")}
                </ClientButton>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
