"use client";

import { useCallback, useEffect, useRef, useState, type FC } from "react";
import { Loader2 } from "lucide-react";
import { ClientButton } from "@/components/client/client-button";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import { apiHref } from "@/lib/app-href";
import { CheckoutErrorAlert } from "@/components/apply/checkout-error-alert";
import { trackClarityCheckout } from "@/lib/analytics/clarity-checkout";
import { checkoutErrorToUserMessage } from "@/lib/payments/checkout-client-messages";
import { decideFincraInlineResume } from "@/lib/payments/fincra-inline-launch";
import {
  claimFincraInlineReference,
  hasFincraInlineReferenceBeenOpened,
  initializeFincraInlineCheckout,
  loadFincraInlineScript,
  type TFincraInlineCheckoutData,
} from "@/lib/payments/fincra-inline";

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
  const [preparing, setPreparing] = useState(() => !hasFincraInlineReferenceBeenOpened(checkout.reference));
  const [widgetOpen, setWidgetOpen] = useState(false);
  const [closed, setClosed] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

  checkoutRef.current = checkout;
  applicationIdRef.current = applicationId;
  onCompletedRef.current = onCompleted;
  onClosedRef.current = onClosed;
  onLaunchFailedChangeRef.current = onLaunchFailedChange;
  onSessionRef.current = onSession;
  onHostedRedirectRef.current = onHostedRedirect;
  onErrorRef.current = onError;
  tRef.current = t;

  const postCheckout = useCallback(async (fincraMode?: "hosted") => {
    const res = await fetch(apiHref("/checkout"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        applicationId: applicationIdRef.current,
        termsAccepted: true,
        ...(fincraMode ? { fincraMode } : {}),
      }),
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
      onErrorRef.current(err instanceof Error ? err.message : tRef.current("checkout.errors.failedDot"));
    }
  }, [postCheckout]);

  const openPopup = useCallback(async () => {
    if (widgetOpenRef.current) return;
    setPreparing(true);
    setClosed(false);
    setLaunchError(null);
    let settled = false;
    try {
      const api = await loadFincraInlineScript();
      const outcome = await initializeFincraInlineCheckout(api, checkoutRef.current, {
        onSuccess: () => {
          settled = true;
          widgetOpenRef.current = false;
          setWidgetOpen(false);
          setPreparing(false);
          onCompletedRef.current();
        },
        onClose: () => {
          settled = true;
          widgetOpenRef.current = false;
          setWidgetOpen(false);
          setPreparing(false);
          setClosed(true);
          trackClarityCheckout("widget_closed", "fincra");
          onClosedRef.current();
        },
      });
      if (settled) {
        setPreparing(false);
        return;
      }
      if (!outcome.ok) {
        widgetOpenRef.current = false;
        setWidgetOpen(false);
        setPreparing(false);
        if (outcome.failure !== "already_open") {
          setLaunchError(tRef.current("payment.fincraLaunchFailed"));
        }
        return;
      }
      widgetOpenRef.current = true;
      setWidgetOpen(true);
      setPreparing(false);
      trackClarityCheckout("widget_opened", "fincra");
    } catch {
      await fallbackToHosted();
    }
  }, [fallbackToHosted]);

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

  useEffect(() => {
    trackClarityCheckout("checkout_open", "fincra");
  }, [checkout.reference]);

  useEffect(() => {
    onLaunchFailedChangeRef.current?.(launchError !== null);
  }, [launchError]);

  useEffect(() => {
    return () => onLaunchFailedChangeRef.current?.(false);
  }, []);

  useEffect(() => {
    const action = decideFincraInlineResume({
      restoredOpenSession: resume,
      referenceAlreadyLaunched: hasFincraInlineReferenceBeenOpened(checkout.reference),
    });
    if (action === "rotate") {
      if (resumeStartedRef.current || widgetOpenRef.current) return;
      resumeStartedRef.current = true;
      let cancelled = false;
      const rotate = async () => {
        setPreparing(true);
        setClosed(false);
        setLaunchError(null);
        try {
          const data = await postCheckout();
          if (cancelled) return;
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
          if (cancelled) return;
          setPreparing(false);
          setLaunchError(err instanceof Error ? err.message : tRef.current("payment.fincraLaunchFailed"));
        }
      };
      void rotate();
      return () => {
        cancelled = true;
        resumeStartedRef.current = false;
      };
    }
    if (!claimFincraInlineReference(checkout.reference)) {
      return;
    }
    void openPopupRef.current();
  }, [checkout.reference, postCheckout, resume]);

  const busy = preparing || widgetOpen || confirming;

  return (
    <div className="w-full space-y-3" data-clarity-mask="true">
      {launchError ? (
        <div className="w-full text-start">
          <CheckoutErrorAlert message={launchError} />
        </div>
      ) : null}
      <div className="relative mx-auto w-full max-w-[450px]">
        <div
          className={
            launchError
              ? "flex flex-col items-center justify-center gap-4 px-4 py-4"
              : "flex min-h-[220px] flex-col items-center justify-center gap-4 px-4 py-8"
          }
        >
          {preparing && !confirming ? (
            <p className="text-muted-foreground text-center text-sm" role="status">
              <Loader2 className="mr-2 inline size-4 animate-spin" />
              {t("payment.preparingCheckout")}
            </p>
          ) : null}
          {!preparing && !confirming ? (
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
          ) : null}
        </div>
        {confirming ? (
          <div
            className="absolute inset-0 flex items-center justify-center bg-card/90 px-4"
            role="status"
            aria-live="polite"
          >
            <p className="text-center text-sm font-medium text-foreground">{t("checkout.confirmingWithServers")}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
};
