"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FC } from "react";
import { flushSync } from "react-dom";
import { ClientDraftPanelSkeleton } from "@/components/client/client-loading";
import { DraftPanelError } from "@/components/apply/draft/draft-panel-error";
import { DraftPaymentSection } from "@/components/apply/draft/draft-payment-section";
import { useApplicationDraft } from "@/components/apply/draft/use-application-draft";
import { useCheckoutQuoteOptional } from "@/components/apply/checkout-quote-provider";
import { usePaymentDisplayCurrency } from "@/components/apply/payment-display-currency";
import { useRefreshQuoteWhenCheckoutEnds } from "@/components/apply/use-refresh-quote-when-checkout-ends";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import { applyExtrasHref, applyPreviousHref, type TApplyWizardMember } from "@/lib/apply/apply-wizard";
import { insuranceStepOffered } from "@/lib/checkout-extras/party-insurance";
import { computeValidation, type Readiness } from "@/lib/documents/validation-readiness";
import { fetchApiEnvelope } from "@/lib/portal/fetch-envelope";
import { apiHref } from "@/lib/app-href";
import type { TResumeCheckoutSession } from "@/lib/payments/checkout-types";
import { reportFincraCheckout } from "@/lib/payments/fincra-checkout-telemetry";
import type { TFincraInlineCheckoutData } from "@/lib/payments/fincra-inline";
import { isTrustedFincraCheckoutUrl } from "@/lib/payments/fincra-embedded";
import { presentFincraResume } from "@/lib/payments/fincra-payment-frame";
import { detectInAppBrowser } from "@/lib/payments/in-app-browser";

interface IApplicationPaymentPanelProps {
  applicationId: string;
}

export const ApplicationPaymentPanel: FC<IApplicationPaymentPanelProps> = ({ applicationId }) => {
  const t = useCustomerT();
  const quote = useCheckoutQuoteOptional();
  const router = useRouter();
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [termsError, setTermsError] = useState<string | null>(null);
  const termsResetKey = quote?.termsResetKey ?? 0;
  const [seenTermsResetKey, setSeenTermsResetKey] = useState(termsResetKey);
  if (seenTermsResetKey !== termsResetKey) {
    setSeenTermsResetKey(termsResetKey);
    setTermsAccepted(false);
  }
  const sessionEpoch = useRef(0);
  const skipResume = useRef(false);
  const cancelInFlight = useRef(false);
  const [embeddedUrl, setEmbeddedUrl] = useState<string | null>(null);
  const [fincraInline, setFincraInline] = useState<TFincraInlineCheckoutData | null>(null);
  const [fincraHostedUrl, setFincraHostedUrl] = useState<string | null>(null);
  const [fincraResume, setFincraResume] = useState(false);
  const [fincraFrameOpen, setFincraFrameOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [cancelLocked, setCancelLocked] = useState(false);
  const [showPaddleRetry, setShowPaddleRetry] = useState(false);
  const [stripeSession, setStripeSession] = useState<{ clientSecret: string; publishableKey: string } | null>(null);
  const [stripeHold, setStripeHold] = useState<{ currency: string } | null>(null);
  const [ziinaHold, setZiinaHold] = useState<{ currency: string } | null>(null);
  const displayCurrency = usePaymentDisplayCurrency();
  const draft = useApplicationDraft(applicationId);
  const app = draft.app;
  const loadDraft = draft.load;
  const setDraftActionMsg = draft.setActionMsg;
  const setDraftCountdown = draft.setCountdown;

  const wizardMembers: TApplyWizardMember[] = draft.members
    .slice()
    .sort((a, b) => a.travelerIndex - b.travelerIndex)
    .map((member) => ({
      applicationId: member.applicationId,
      hasPassport: Boolean(draft.memberStates[member.applicationId]?.docsByType.passport_copy),
    }));
  const documentsPath = insuranceStepOffered(quote?.preview ?? null)
    ? applyExtrasHref(applicationId)
    : applyPreviousHref(applicationId, wizardMembers, {
    screen: "payment",
    travellerId: null,
  });
  const submittedPath = `/apply/applications/${encodeURIComponent(applicationId)}/submitted`;
  const paidRef = useRef(false);
  const pollCleanupRef = useRef<(() => void) | null>(null);
  const pollUntilPaidRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    paidRef.current = app?.paymentStatus === "paid";
  }, [app?.paymentStatus]);

  const goToSubmitted = useCallback(() => {
    setDraftCountdown(null);
    router.push(submittedPath);
  }, [router, setDraftCountdown, submittedPath]);

  useEffect(() => {
    if (app?.paymentStatus === "paid") {
      goToSubmitted();
    }
  }, [app?.paymentStatus, goToSubmitted]);

  useEffect(() => {
    if (cancelInFlight.current) return;
    if (app?.paymentStatus !== "checkout_created") {
      skipResume.current = false;
      return;
    }
    if (skipResume.current || embeddedUrl || fincraInline || fincraHostedUrl || stripeSession) return;

    let cancelled = false;
    const epoch = sessionEpoch.current;
    const run = async () => {
      const res = await fetchApiEnvelope<TResumeCheckoutSession>(
        apiHref(`/applications/${encodeURIComponent(applicationId)}/checkout-session`),
      );
      if (cancelled || epoch !== sessionEpoch.current) return;
      if (!res.ok) {
        setCheckoutError(t("checkout.errors.sessionUnavailable"));
        return;
      }
      const data = res.data;
      if (data.kind === "stripe_summary") {
        setShowPaddleRetry(false);
        setZiinaHold(null);
        setStripeHold({ currency: data.currency });
        return;
      }
      if (data.kind === "fincra_redirect") {
        if (!isTrustedFincraCheckoutUrl(data.redirectUrl)) {
          setCheckoutError(t("checkout.errors.providerUnavailable"));
          return;
        }
        setFincraHostedUrl(data.redirectUrl);
        reportFincraCheckout({
          event: "hosted_redirect",
          path: "hosted",
          inApp: detectInAppBrowser(navigator.userAgent),
        });
        window.location.assign(data.redirectUrl);
        return;
      }
      if (data.kind === "fincra_inline") {
        setShowPaddleRetry(false);
        setFincraResume(true);
        setFincraInline(data.checkout);
        if (presentFincraResume(data.kind) === "summary") setFincraFrameOpen(false);
        return;
      }
      if (data.kind === "open") {
        setShowPaddleRetry(false);
        setStripeHold(null);
        setStripeSession(null);
        setEmbeddedUrl(data.embeddedUrl);
        setZiinaHold({ currency: data.currency?.trim().toUpperCase() ?? "" });
        return;
      }
      if (data.kind === "paid") {
        goToSubmitted();
        return;
      }
      if (data.kind === "confirming") {
        pollUntilPaidRef.current();
        return;
      }
      if (data.kind === "not_ziina") {
        setShowPaddleRetry(true);
        return;
      }
      if (data.kind === "closed") {
        setCheckoutError(t("checkout.errors.paymentNotCompleted"));
        return;
      }
      if (epoch !== sessionEpoch.current) return;
      setCheckoutError(t("checkout.errors.sessionUnavailable"));
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [app?.paymentStatus, applicationId, embeddedUrl, fincraHostedUrl, fincraInline, goToSubmitted, stripeSession, t]);

  useEffect(() => {
    return () => {
      pollCleanupRef.current?.();
    };
  }, []);

  const pollUntilPaid = useCallback(() => {
    pollCleanupRef.current?.();
    setConfirming(true);
    setDraftActionMsg(t("checkout.confirmingWithServers"));
    const startedAt = Date.now();
    let delay = 1000;
    const state: { cancelled: boolean; timer?: ReturnType<typeof setTimeout> } = { cancelled: false };

    const tick = async () => {
      if (state.cancelled || paidRef.current) return;
      if (Date.now() - startedAt > 120_000) {
        state.cancelled = true;
        if (state.timer) clearTimeout(state.timer);
        setConfirming(false);
        setDraftActionMsg(null);
        setCheckoutError(t("checkout.takingLonger"));
        return;
      }
      await fetchApiEnvelope(apiHref(`/applications/${encodeURIComponent(applicationId)}/checkout/reconcile`), {
        method: "POST",
      });
      if (state.cancelled || paidRef.current) return;
      await loadDraft({ silent: true });
      if (state.cancelled || paidRef.current) return;
      delay = Math.min(delay + 250, 2000);
      state.timer = setTimeout(() => void tick(), delay);
    };
    void tick();
    pollCleanupRef.current = () => {
      state.cancelled = true;
      if (state.timer) clearTimeout(state.timer);
    };
  }, [applicationId, loadDraft, setDraftActionMsg, t]);

  useEffect(() => {
    pollUntilPaidRef.current = pollUntilPaid;
  }, [pollUntilPaid]);

  const onZiinaEmbedded = useCallback(
    (url: string) => {
      setCheckoutError(null);
      setShowPaddleRetry(false);
      setFincraInline(null);
      setEmbeddedUrl(url);
      void loadDraft({ silent: true });
    },
    [loadDraft],
  );

  const onFincraInline = useCallback(
    (session: TFincraInlineCheckoutData) => {
      setCheckoutError(null);
      setShowPaddleRetry(false);
      setEmbeddedUrl(null);
      setFincraHostedUrl(null);
      setFincraResume(false);
      setFincraFrameOpen(true);
      setFincraInline(session);
      void loadDraft({ silent: true });
    },
    [loadDraft],
  );

  const onFincraCompleted = useCallback(() => {
    pollUntilPaid();
  }, [pollUntilPaid]);

  const onFincraClosed = useCallback(() => {
    setConfirming(false);
    setFincraFrameOpen(false);
    setFincraResume(true);
  }, []);

  const onTryFincraAgain = useCallback(() => {
    setCheckoutError(null);
    setFincraResume(true);
    setFincraFrameOpen(true);
  }, []);

  const onZiinaCompleted = useCallback(() => {
    pollUntilPaid();
  }, [pollUntilPaid]);

  const onZiinaFailed = useCallback(() => {
    setConfirming(false);
    quote?.setPaying(false);
    setCheckoutError(t("checkout.errors.paymentNotCompleted"));
  }, [quote, t]);

  const onZiinaCanceled = useCallback(() => {
    setConfirming(false);
    quote?.setPaying(false);
    setCheckoutError(t("checkout.errors.paymentNotCompleted"));
  }, [quote, t]);

  const cancelOpenCheckout = useCallback(async (): Promise<boolean> => {
    if (cancelInFlight.current) return false;
    cancelInFlight.current = true;
    const epoch = ++sessionEpoch.current;
    skipResume.current = true;
    const urlToRestore = embeddedUrl;
    const restoreZiina = () => {
      if (sessionEpoch.current !== epoch) return;
      skipResume.current = false;
      if (urlToRestore) setEmbeddedUrl(urlToRestore);
    };
    flushSync(() => {
      setEmbeddedUrl(null);
      setCancelLocked(true);
    });
    let cancelled = false;
    try {
      cancelled = await draft.cancelCheckout();
    } catch (error) {
      restoreZiina();
      throw error;
    } finally {
      if (sessionEpoch.current === epoch) {
        cancelInFlight.current = false;
        setCancelLocked(false);
      }
    }
    if (!cancelled) {
      restoreZiina();
      return false;
    }
    setCheckoutError(null);
    setEmbeddedUrl(null);
    setFincraInline(null);
    setFincraHostedUrl(null);
    setFincraResume(false);
    setFincraFrameOpen(false);
    setStripeSession(null);
    setStripeHold(null);
    setZiinaHold(null);
    setConfirming(false);
    setShowPaddleRetry(false);
    pollCleanupRef.current?.();
    return true;
  }, [draft, embeddedUrl]);

  const onEditFincraDetails = useCallback(async () => {
    const cancelled = await cancelOpenCheckout();
    if (!cancelled) return;
    router.push(documentsPath);
  }, [cancelOpenCheckout, documentsPath, router]);

  useRefreshQuoteWhenCheckoutEnds(draft.app?.paymentStatus, quote?.refreshQuote);

  useEffect(() => {
    if (!quote) return;
    quote.registerCancelCheckout(cancelOpenCheckout);
    return () => quote.registerCancelCheckout(null);
  }, [quote, cancelOpenCheckout]);

  const setPaymentConfirming = quote?.setPaymentConfirming;
  useEffect(() => {
    if (!setPaymentConfirming) return;
    setPaymentConfirming(confirming);
    return () => setPaymentConfirming(false);
  }, [setPaymentConfirming, confirming]);

  const setCheckoutSessionOpen = quote?.setCheckoutSessionOpen;
  useEffect(() => {
    if (!setCheckoutSessionOpen) return;
    const open =
      app?.paymentStatus === "checkout_created" ||
      Boolean(embeddedUrl) ||
      Boolean(fincraHostedUrl) ||
      fincraFrameOpen ||
      confirming;
    setCheckoutSessionOpen(open);
    return () => setCheckoutSessionOpen(false);
  }, [setCheckoutSessionOpen, app?.paymentStatus, embeddedUrl, fincraHostedUrl, fincraFrameOpen, confirming]);

  if (draft.loading) {
    return <ClientDraftPanelSkeleton />;
  }

  if (draft.error || !app) {
    return (
      <DraftPanelError
        error={draft.error}
        lostCheckoutSession={draft.lostCheckoutSession}
        onRetry={() => void draft.load()}
      />
    );
  }

  const validationEmail = app.isGuest ? app.guestEmail : "signed-in";
  const paymentReadiness: Readiness = computeValidation({
    profile: { ...app.applicant, email: validationEmail },
    uploads: draft.uploadPresence,
    now: new Date(),
  }).paymentReadiness;

  const requiredSlotKeys =
    draft.uploadPresence.memberRequiredUploads?.flatMap((m) => m.requiredSlotKeys) ?? [];
  const uploadedTypes = [
    ...new Set(
      draft.uploadPresence.memberRequiredUploads?.flatMap((m) => m.uploadedDocumentTypes) ?? [],
    ),
  ];
  const sessionLoading =
    app.paymentStatus === "checkout_created" &&
    !embeddedUrl &&
    !fincraInline &&
    !fincraHostedUrl &&
    !showPaddleRetry &&
    !stripeHold &&
    !ziinaHold &&
    !stripeSession &&
    !checkoutError &&
    !confirming;

  return (
    <div className="space-y-8">
      {draft.actionMsg ? (
        <p className="text-accent-foreground border-accent/30 bg-accent/15 text-sm border-b-2 border-l-accent px-3 py-2">
          {draft.actionMsg}
        </p>
      ) : null}

      <DraftPaymentSection
        applicationId={applicationId}
        app={app}
        paymentReadiness={paymentReadiness}
        requiredSlotKeys={requiredSlotKeys}
        uploadedTypes={uploadedTypes}
        countdown={draft.countdown}
        checkoutError={checkoutError}
        onDismissCheckoutError={() => setCheckoutError(null)}
        onCancelCheckout={quote ? quote.cancelCheckout : () => void cancelOpenCheckout()}
        payBlocked={quote?.payBlocked ?? false}
        payDescribedBy={quote?.payDescribedBy ?? null}
        termsAccepted={termsAccepted}
        onTermsAcceptedChange={setTermsAccepted}
        termsError={termsError}
        onTermsError={setTermsError}
        onPayingChange={quote?.setPaying}
        onCheckoutStarted={quote?.refreshQuote}
        checkout={{
          onZiinaEmbedded,
          onFincraInline,
          onFincraRedirect: (url) => {
            if (!isTrustedFincraCheckoutUrl(url)) {
              setCheckoutError(t("checkout.errors.providerUnavailable"));
              return;
            }
            setCheckoutError(null);
            setFincraInline(null);
            setFincraHostedUrl(url);
            reportFincraCheckout({
              event: "hosted_redirect",
              path: "hosted",
              inApp: detectInAppBrowser(navigator.userAgent),
            });
            window.location.assign(url);
          },
          onFincraCompleted,
          onFincraClosed,
          onZiinaCompleted,
          onZiinaFailed,
          onZiinaCanceled,
          onOverlayClosed: () => void loadDraft({ silent: true }),
          onSuccess: goToSubmitted,
          onStartCheckoutTimer: () => {
            if (draft.countdown === null) setDraftCountdown(600);
          },
          onError: (msg: string) => {
            setCheckoutError(msg);
            document.getElementById("draft-payment-section")?.scrollIntoView({ behavior: "smooth" });
          },
          onStripeSession: (session) => {
            setCheckoutError(null);
            setZiinaHold(null);
            setStripeHold({ currency: session.currency });
            setStripeSession({ clientSecret: session.clientSecret, publishableKey: session.publishableKey });
          },
        }}
        stripeSession={stripeSession}
        stripeHold={stripeHold}
        ziinaHold={ziinaHold}
        onPaymentCurrencyChange={displayCurrency?.setCurrency}
        embeddedUrl={embeddedUrl}
        fincraInline={fincraInline}
        fincraHostedUrl={fincraHostedUrl}
        fincraResume={fincraResume}
        fincraFrameOpen={fincraInline ? fincraFrameOpen : undefined}
        onEditFincraDetails={onEditFincraDetails}
        onTryFincraAgain={onTryFincraAgain}
        confirming={confirming}
        cancelLocked={cancelLocked}
        sessionLoading={sessionLoading}
        showPaddleRetry={app.paymentStatus === "checkout_created" && showPaddleRetry}
        onLeaveCheckout={cancelOpenCheckout}
        onPrevious={() => router.push(documentsPath)}
      />

      <p className="text-muted-foreground text-center text-xs">
        <Link href="/" className="text-link inline-flex min-h-11 items-center hover:underline">
          {t("draft.startAnotherDraft")}
        </Link>
      </p>
    </div>
  );
};
