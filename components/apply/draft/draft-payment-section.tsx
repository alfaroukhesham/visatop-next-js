"use client";

import { useEffect, useRef, useState, type FC } from "react";
import { CheckCircle2 } from "lucide-react";
import { ClientButton } from "@/components/client/client-button";
import { useCustomerLocale, useCustomerT } from "@/components/client/customer-i18n-provider";
import type { PublicApplication } from "@/lib/applications/public-application";
import { customerLooksCompleteForPayCopy } from "@/lib/apply/payment-copy";
import type { Readiness } from "@/lib/documents/validation-readiness";
import { CancelOpenCheckoutDialog } from "../cancel-open-checkout-dialog";
import { CheckoutErrorAlert } from "../checkout-error-alert";
import {
  CHECKOUT_TERMS_CHECKBOX_ID,
  CHECKOUT_TERMS_ERROR_ID,
  CheckoutTermsCheckbox,
} from "../checkout-terms-checkbox";
import { PaddleCheckoutButton } from "../paddle-checkout-button";
import { ApplyCompactStickySlot } from "@/components/apply/apply-compact-sticky-slot";
import {
  APPLY_PRIMARY_CTA_ROW_CLASS,
  APPLY_STEP_PREVIOUS_CLASS,
} from "@/components/apply/apply-primary-cta";
import { APPLY_PAYMENT_IN_VIEW_THRESHOLD, APPLY_STICKY_CTA_MEDIA_QUERY } from "@/components/apply/apply-ready-continue";
import { useNarrowViewport } from "@/lib/client/use-narrow-viewport";
import { FincraHostedFallback } from "../fincra-hosted-fallback";
import { FincraInlineCheckout } from "../fincra-inline-checkout";
import { FincraPaymentPanel } from "../fincra-payment-panel";
import { ZiinaEmbeddedCheckout } from "../ziina-embedded-checkout";
import { PaymentWhatsAppHelp } from "../payment-whatsapp-help";
import { PaymentProviderChoice, type TPaymentChoiceSelection } from "../payment-provider-choice";
import type { TCheckoutPayMethod } from "@/lib/apply/mobile-checkout-submit";
import { StripeElementsCheckout, StripeSessionChoice } from "../stripe-elements-checkout";
import { apiHref } from "@/lib/app-href";
import { checkoutErrorToUserMessage } from "@/lib/payments/checkout-client-messages";
import type { TFincraInlineCheckoutData } from "@/lib/payments/fincra-inline";
import { formatLocalCheckoutCurrencyName } from "@/lib/payments/local-checkout-config";
import { cn } from "@/lib/utils";

type CheckoutHandlers = {
  onZiinaEmbedded: (embeddedUrl: string) => void;
  onFincraInline: (checkout: TFincraInlineCheckoutData) => void;
  onFincraRedirect: (redirectUrl: string) => void;
  onFincraCompleted: () => void;
  onFincraClosed: () => void;
  onZiinaCompleted: () => void;
  onZiinaFailed: () => void;
  onZiinaCanceled: () => void;
  onOverlayClosed: () => void;
  onSuccess: () => void;
  onStartCheckoutTimer: () => void;
  onError: (msg: string) => void;
  onStripeSession?: (session: { clientSecret: string; publishableKey: string; currency: string }) => void;
};

type TCancelCheckoutResult = void | boolean | Promise<void | boolean>;

interface IDraftPaymentSectionProps {
  applicationId: string;
  app: PublicApplication;
  paymentReadiness: Readiness;
  requiredSlotKeys: string[];
  uploadedTypes: string[];
  countdown: number | null;
  checkoutError: string | null;
  onDismissCheckoutError: () => void;
  /** True when the open session was released. False when the customer can try again. */
  onCancelCheckout: () => TCancelCheckoutResult;
  checkout: CheckoutHandlers;
  embeddedUrl: string | null;
  fincraInline: TFincraInlineCheckoutData | null;
  /** Same-tab Fincra hosted checkout. The customer can pay without leaving the application. */
  fincraHostedUrl?: string | null;
  /** Restored Fincra session: rotate the attempt reference before opening the widget. */
  fincraResume?: boolean;
  /** True shows the in-page payment frame. False keeps the summary without opening it. */
  fincraFrameOpen?: boolean;
  onEditFincraDetails?: () => void;
  onTryFincraAgain?: () => void;
  confirming: boolean;
  /** True while checkout-cancel is in flight. Disables Cancel without the confirming copy. */
  cancelLocked?: boolean;
  sessionLoading: boolean;
  showPaddleRetry: boolean;
  payBlocked?: boolean;
  payDescribedBy?: string | null;
  termsAccepted: boolean;
  onTermsAcceptedChange: (accepted: boolean) => void;
  termsError: string | null;
  onTermsError: (message: string | null) => void;
  onPayingChange?: (paying: boolean) => void;
  onCheckoutStarted?: () => void;
  onPrevious?: () => void;
  /** Cancels the open checkout via the existing endpoint. False keeps the customer on this step. */
  onLeaveCheckout?: () => Promise<boolean>;
  stripeSession?: { clientSecret: string; publishableKey: string } | null;
  stripeHold?: { currency: string } | null;
  ziinaHold?: { currency: string } | null;
  onPaymentCurrencyChange?: (currency: string) => void;
}

export const DraftPaymentSection: FC<IDraftPaymentSectionProps> = ({
  applicationId,
  app,
  paymentReadiness,
  requiredSlotKeys,
  uploadedTypes,
  countdown,
  checkoutError,
  onDismissCheckoutError,
  onCancelCheckout,
  checkout,
  embeddedUrl,
  fincraInline,
  fincraHostedUrl = null,
  fincraResume = false,
  fincraFrameOpen,
  onEditFincraDetails,
  onTryFincraAgain,
  confirming,
  cancelLocked = false,
  sessionLoading,
  showPaddleRetry,
  payBlocked = false,
  payDescribedBy = null,
  termsAccepted,
  onTermsAcceptedChange,
  termsError,
  onTermsError,
  onPayingChange,
  onCheckoutStarted,
  onPrevious,
  onLeaveCheckout,
  stripeSession = null,
  stripeHold = null,
  ziinaHold = null,
  onPaymentCurrencyChange,
}) => {
  const t = useCustomerT();
  const locale = useCustomerLocale();
  const [termsErrorNonce, setTermsErrorNonce] = useState(0);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leavePending, setLeavePending] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [fincraWindowFailed, setFincraWindowFailed] = useState(false);
  const [hostedLinkCopied, setHostedLinkCopied] = useState(false);
  const [hostedCopyFailed, setHostedCopyFailed] = useState(false);
  const [openingCheckout, setOpeningCheckout] = useState(false);
  const [sessionBlocked, setSessionBlocked] = useState(false);
  const [checkoutEpoch, setCheckoutEpoch] = useState(0);
  const [pickedChoice, setPickedChoice] = useState<TPaymentChoiceSelection | null>(null);
  const [payMethod, setPayMethod] = useState<TCheckoutPayMethod>("card");
  const placeInFlight = useRef(false);
  const leavingCheckout = useRef(false);
  const preparedSessionKey = useRef<string | null>(null);
  const checkoutAttempt = useRef(0);
  const sawCancelLock = useRef(false);
  const pickedChoiceRef = useRef(pickedChoice);
  const placeChoiceRef = useRef<(selection: TPaymentChoiceSelection) => Promise<void>>(async () => undefined);
  const sectionRef = useRef<HTMLElement>(null);
  const compact = useNarrowViewport(APPLY_STICKY_CTA_MEDIA_QUERY);
  const [sectionInView, setSectionInView] = useState(false);
  useEffect(() => {
    const node = sectionRef.current;
    if (!node || !compact) return;
    const observer = new IntersectionObserver(([entry]) => {
      setSectionInView(Boolean(entry?.isIntersecting));
    }, { threshold: APPLY_PAYMENT_IN_VIEW_THRESHOLD });
    observer.observe(node);
    return () => observer.disconnect();
  }, [compact]);
  const payCopyComplete = customerLooksCompleteForPayCopy({
    requiredSlotKeys,
    uploadedTypes,
    hasFullName: Boolean(app.applicant.fullName?.trim()),
    hasDateOfBirth: Boolean(app.applicant.dateOfBirth?.trim()),
    hasPassportNumber: Boolean(app.applicant.passportNumber?.trim()),
  });

  const showUnpaidPay =
    paymentReadiness === "ready" &&
    app.paymentStatus === "unpaid" &&
    !embeddedUrl &&
    !fincraInline &&
    !fincraHostedUrl;
  const showPaymentFrame = Boolean(fincraInline) && fincraFrameOpen === true;
  const showFincraSummary = Boolean(fincraInline) && fincraFrameOpen === false && !fincraHostedUrl;
  const showCheckoutCard =
    app.paymentStatus !== "paid" &&
    (app.paymentStatus === "checkout_created" ||
      Boolean(embeddedUrl) ||
      Boolean(fincraInline) ||
      Boolean(fincraHostedUrl));

  const fincraLocalCheckout = app.checkoutOffer?.provider === "fincra";
  const localCurrencyName = fincraLocalCheckout
    ? formatLocalCheckoutCurrencyName(app.checkoutOffer?.currency ?? "", locale)
    : "";
  const alertNamesReset = Boolean(checkoutError?.includes(t("payment.cancelAndReset")));
  const checkoutOpen =
    app.paymentStatus === "checkout_created" ||
    Boolean(embeddedUrl) ||
    Boolean(fincraInline) ||
    Boolean(fincraHostedUrl) ||
    Boolean(stripeSession) ||
    Boolean(stripeHold) ||
    Boolean(ziinaHold) ||
    sessionBlocked ||
    checkoutError === t("checkout.errors.checkoutInProgress");
  // checkout-cancel uses one 409 for a missing application, nothing pending, and a paid
  // payment. Only a failure while this application still has an open checkout should
  // block Previous. A closed unpaid session must stay able to go back.
  const checkoutStillOpen =
    app.paymentStatus === "checkout_created" ||
    app.paymentStatus === "paid" ||
    app.checkoutState === "pending" ||
    Boolean(embeddedUrl) ||
    Boolean(fincraInline) ||
    Boolean(fincraHostedUrl) ||
    Boolean(stripeSession) ||
    Boolean(stripeHold) ||
    Boolean(ziinaHold);
  const copyHostedLink = async () => {
    if (!fincraHostedUrl) return;
    try {
      await navigator.clipboard.writeText(fincraHostedUrl);
      setHostedLinkCopied(true);
      setHostedCopyFailed(false);
    } catch {
      setHostedLinkCopied(false);
      setHostedCopyFailed(true);
    }
  };
  const requestPrevious = () => {
    if (!onPrevious || confirming) return;
    if (!checkoutOpen) {
      onPrevious();
      return;
    }
    setLeaveError(null);
    setLeaveOpen(true);
  };
  const requestCancel = () => {
    if (confirming || cancelLocked) return;
    void (async () => {
      const released = await onCancelCheckout();
      if (released === true) setSessionBlocked(false);
      if (released === false && checkoutStillOpen) setSessionBlocked(true);
    })();
  };
  const confirmLeave = async () => {
    if (!onPrevious || confirming || leavingCheckout.current) return;
    setLeavePending(true);
    setLeaveError(null);
    // Cancel clears the hold while this section is still mounted. Mark the leave
    // first so the unpaid prepare effect cannot open a replacement checkout.
    leavingCheckout.current = true;
    try {
      const ok = onLeaveCheckout ? await onLeaveCheckout() : false;
      if (!ok) {
        leavingCheckout.current = false;
        setLeaveError(t("payment.leaveCheckoutFailed"));
        return;
      }
      setLeaveOpen(false);
      onPrevious();
    } catch {
      leavingCheckout.current = false;
      setLeaveError(t("payment.leaveCheckoutFailed"));
    } finally {
      setLeavePending(false);
    }
  };
  const previousButton = onPrevious ? (
    <ClientButton
      type="button"
      variant="outline"
      brand="white"
      className={APPLY_STEP_PREVIOUS_CLASS}
      disabled={confirming}
      aria-disabled={confirming || undefined}
      title={confirming ? t("payment.confirmingLeaveBlocked") : undefined}
      onClick={requestPrevious}
    >
      {t("payment.previous")}
    </ClientButton>
  ) : null;
  const payCheckoutButton = (
    <PaddleCheckoutButton
      applicationId={applicationId}
      termsAccepted={termsAccepted}
      disabled={payBlocked}
      describedBy={
        [payDescribedBy, termsError ? CHECKOUT_TERMS_ERROR_ID : null].filter(Boolean).join(" ") || null
      }
      onPayingChange={onPayingChange}
      onCheckoutStarted={onCheckoutStarted}
      onTermsRejected={() => {
        onTermsError(t("checkout.errors.termsRequired"));
        setTermsErrorNonce((nonce) => nonce + 1);
        const termsCheckbox = document.getElementById(CHECKOUT_TERMS_CHECKBOX_ID);
        termsCheckbox?.scrollIntoView({ block: "center" });
        termsCheckbox?.focus({ preventScroll: true });
      }}
      onZiinaEmbedded={(url) => {
        onDismissCheckoutError();
        checkout.onZiinaEmbedded(url);
      }}
      onFincraInline={(session) => {
        onDismissCheckoutError();
        checkout.onFincraInline(session);
      }}
      onFincraRedirect={(url) => {
        onDismissCheckoutError();
        checkout.onFincraRedirect(url);
      }}
      onOverlayClosed={checkout.onOverlayClosed}
      onSuccess={checkout.onSuccess}
      onCancel={checkout.onStartCheckoutTimer}
      onError={checkout.onError}
    />
  );
  const payButton = (
    <div className="space-y-4">
      <CheckoutTermsCheckbox
        checked={termsAccepted}
        onCheckedChange={(next) => {
          onTermsAcceptedChange(next);
          onTermsError(next ? null : t("checkout.errors.termsRequired"));
        }}
        error={termsError}
        errorKey={termsErrorNonce}
      />
      {fincraLocalCheckout ? (
        <p className="text-muted-foreground text-sm">
          {t("payment.payInLocalCurrencyHint", { currencyName: localCurrencyName })}
        </p>
      ) : null}
      <ApplyCompactStickySlot
        pin={sectionInView}
        inline={
          <div className={APPLY_PRIMARY_CTA_ROW_CLASS}>
            {previousButton}
            {payCheckoutButton}
          </div>
        }
        sticky={
          <div className={APPLY_PRIMARY_CTA_ROW_CLASS}>
            {previousButton}
            {payCheckoutButton}
          </div>
        }
      />
      {fincraLocalCheckout ? <PaymentWhatsAppHelp /> : null}
    </div>
  );

  const hasChoices = (app.paymentChoices?.length ?? 0) > 0;
  const placeChoice = async (selection: TPaymentChoiceSelection) => {
    if (leavingCheckout.current || placeInFlight.current) return;
    placeInFlight.current = true;
    setOpeningCheckout(true);
    onPayingChange?.(true);
    let attempt = checkoutAttempt.current;
    try {
      let recover = false;
      let releasedZiinaSwitch = false;
      for (;;) {
        if (selection.provider === "ziina" && (stripeSession || stripeHold) && !releasedZiinaSwitch) {
          releasedZiinaSwitch = true;
          const released = onLeaveCheckout ? await onLeaveCheckout() : false;
          if (!released) {
            if (attempt === checkoutAttempt.current) checkout.onError(t("payment.leaveCheckoutFailed"));
            return;
          }
          attempt = checkoutAttempt.current;
        }
        if (leavingCheckout.current) return;
        const res = await fetch(apiHref("/checkout"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            applicationId,
            termsAccepted: true,
            paymentProvider: selection.provider,
            paymentCurrency: selection.currency,
          }),
        });
        let envelope: {
          ok?: boolean;
          data?: {
            provider?: string;
            clientSecret?: string;
            publishableKey?: string;
            status?: string;
            embeddedUrl?: string;
          };
          error?: { code?: string; message?: string; details?: { reason?: string } };
        } = {};
        let parsed = true;
        try {
          const raw = await res.text();
          envelope = raw ? (JSON.parse(raw) as typeof envelope) : {};
        } catch {
          parsed = false;
        }
        const reason = envelope.error?.details?.reason;
        const failed = !parsed || !res.ok || !envelope.ok || !envelope.data;
        if (failed && parsed && reason === "checkout_in_progress" && !recover) {
          recover = true;
          preparedSessionKey.current = null;
          const released = onLeaveCheckout ? await onLeaveCheckout() : false;
          if (released) setSessionBlocked(false);
          attempt = checkoutAttempt.current;
          continue;
        }
        if (attempt !== checkoutAttempt.current) {
          preparedSessionKey.current = null;
          setCheckoutEpoch((epoch) => epoch + 1);
          return;
        }
        if (failed) {
          if (selection.provider === "stripe") preparedSessionKey.current = null;
          if (reason === "checkout_in_progress") setSessionBlocked(true);
          checkout.onError(
            parsed ? checkoutErrorToUserMessage(envelope.error, t) : t("checkout.errors.failedDot"),
          );
          return;
        }
        setSessionBlocked(false);
        onCheckoutStarted?.();
        const data = envelope.data;
        if (!data) {
          checkout.onError(t("checkout.errors.failedDot"));
          return;
        }
        if (data.provider === "stripe" && data.status === "complete") {
          checkout.onSuccess();
          return;
        }
        if (data.provider === "stripe" && data.clientSecret && data.publishableKey) {
          preparedSessionKey.current = `${applicationId}:${selection.currency}`;
          checkout.onStripeSession?.({
            clientSecret: data.clientSecret,
            publishableKey: data.publishableKey,
            currency: selection.currency,
          });
          return;
        }
        if (data.provider === "ziina" && data.embeddedUrl) {
          onDismissCheckoutError();
          checkout.onZiinaEmbedded(data.embeddedUrl);
          return;
        }
        checkout.onError(checkoutErrorToUserMessage(envelope.error, t));
        return;
      }
    } catch (err: unknown) {
      if (attempt !== checkoutAttempt.current) {
        preparedSessionKey.current = null;
        setCheckoutEpoch((epoch) => epoch + 1);
        return;
      }
      if (selection.provider === "stripe") preparedSessionKey.current = null;
      checkout.onError(err instanceof Error ? err.message : t("checkout.errors.failedDot"));
    } finally {
      placeInFlight.current = false;
      setOpeningCheckout(false);
      onPayingChange?.(false);
    }
  };
  useEffect(() => {
    pickedChoiceRef.current = pickedChoice;
  }, [pickedChoice]);
  useEffect(() => {
    placeChoiceRef.current = placeChoice;
  });
  useEffect(() => {
    if (cancelLocked) {
      if (!sawCancelLock.current) {
        checkoutAttempt.current += 1;
        preparedSessionKey.current = null;
      }
      sawCancelLock.current = true;
      return;
    }
    if (sawCancelLock.current) {
      preparedSessionKey.current = null;
      sawCancelLock.current = false;
    }
  }, [cancelLocked]);
  const stripeChoice = (app.paymentChoices ?? []).find((choice) => choice.provider === "stripe") ?? null;
  useEffect(() => {
    if (leavingCheckout.current) return;
    if (!termsAccepted || payBlocked || confirming || cancelLocked) return;
    if (!stripeChoice) return;
    if (stripeSession || stripeHold || ziinaHold || embeddedUrl || fincraInline || fincraHostedUrl) return;
    if (app.paymentStatus !== "unpaid") return;
    if (placeInFlight.current) return;
    const picked = pickedChoiceRef.current;
    const currency = picked?.provider === "stripe" ? picked.currency : stripeChoice.defaultCurrency;
    const key = `${applicationId}:${currency}`;
    if (preparedSessionKey.current === key) return;
    preparedSessionKey.current = key;
    void placeChoiceRef.current({ provider: "stripe", currency });
  }, [
    app.paymentStatus,
    applicationId,
    cancelLocked,
    checkoutEpoch,
    confirming,
    embeddedUrl,
    fincraHostedUrl,
    fincraInline,
    payBlocked,
    stripeChoice,
    stripeHold,
    stripeSession,
    termsAccepted,
    ziinaHold,
  ]);
  const choiceProps = {
    choices: app.paymentChoices ?? [],
    catalogCurrency: app.catalogCurrency,
    termsAccepted,
    onTermsAcceptedChange,
    termsError,
    onTermsError,
    confirming,
    resume: Boolean(stripeHold) && !stripeSession,
    cancelLocked,
    initialSelection: pickedChoice,
    sessionCurrency: stripeSession ? stripeHold?.currency ?? null : null,
    lockedSelection: ziinaHold
      ? {
          provider: "ziina" as const,
          currency:
            ziinaHold.currency ||
            (app.paymentChoices ?? []).find((choice) => choice.provider === "ziina")?.defaultCurrency ||
            "USD",
        }
      : null,
    ziinaForm: embeddedUrl ? (
      <ZiinaEmbeddedCheckout
        embeddedUrl={embeddedUrl}
        applicationId={applicationId}
        confirming={confirming}
        onCompleted={checkout.onZiinaCompleted}
        onFailed={checkout.onZiinaFailed}
        onCanceled={checkout.onZiinaCanceled}
      />
    ) : null,
    hidePlaceOrder: Boolean(fincraInline) || Boolean(fincraHostedUrl),
    initialMethod: payMethod,
    onMethodChange: (method: TCheckoutPayMethod) => {
      setPayMethod((current) => (current === method ? current : method));
    },
    onSelectionChange: (selection: TPaymentChoiceSelection) => {
      setPickedChoice((current) =>
        current?.provider === selection.provider && current.currency === selection.currency ? current : selection,
      );
      onPaymentCurrencyChange?.(selection.currency);
    },
  };
  const choiceCard = !hasChoices ? null : stripeSession ? (
    <StripeElementsCheckout
      publishableKey={stripeSession.publishableKey}
      clientSecret={stripeSession.clientSecret}
    >
      <StripeSessionChoice
        {...choiceProps}
        applicationId={applicationId}
        onError={checkout.onError}
        onOtherProvider={(selection) => void placeChoice(selection)}
        onPayingChange={onPayingChange}
      />
    </StripeElementsCheckout>
  ) : (
    <PaymentProviderChoice
      {...choiceProps}
      paying={openingCheckout}
      onPlaceOrder={(selection) => void placeChoice(selection)}
    />
  );

  const openSessionReset =
    hasChoices && (sessionBlocked || alertNamesReset) ? (
      <div className="flex w-full justify-start">
        <ClientButton
          type="button"
          variant="ghost"
          className="text-secondary hover:bg-accent hover:text-secondary h-11 min-h-11 w-fit max-w-full justify-start self-start px-0 text-base font-medium underline decoration-secondary/50 underline-offset-4"
          disabled={confirming || cancelLocked}
          aria-disabled={confirming || cancelLocked || undefined}
          title={confirming ? t("payment.confirmingLeaveBlocked") : undefined}
          onClick={requestCancel}
        >
          {t("payment.cancelAndReset")}
        </ClientButton>
      </div>
    ) : null;

  return (
    <section
      ref={sectionRef}
      id="draft-payment-section"
      className="scroll-mt-[var(--wp-shell-header-height,130px)] space-y-4"
      data-clarity-mask="true"
    >
      {paymentReadiness !== "ready" && app.paymentStatus === "unpaid" && (
        <div className="rounded-[12px] border border-border bg-muted/20 p-5 sm:p-6">
          <p className="text-muted-foreground text-sm">{t("pay.blockedMissingDocs")}</p>
        </div>
      )}

      {showUnpaidPay && hasChoices ? (
        <div className="space-y-4">
          {checkoutError ? <CheckoutErrorAlert message={checkoutError} /> : null}
          {openSessionReset}
          {choiceCard}
          <div data-whatsapp-inline="">
            <PaymentWhatsAppHelp />
          </div>
        </div>
      ) : null}

      {showUnpaidPay && !hasChoices && (
        <div className="space-y-4 rounded-[12px] border-2 border-primary bg-primary/5 p-5 shadow-[0_8px_32px_rgba(1,32,49,0.08)] sm:p-6">
          <h2 tabIndex={-1} className="font-heading text-base! font-semibold md:text-lg!">{t("payment.initiatePaymentTitle")}</h2>
          <p className="text-sm text-muted-foreground">
            {payCopyComplete ? t("pay.payNowComplete") : t("pay.payNowIncomplete")}
          </p>
          {checkoutError ? <CheckoutErrorAlert message={checkoutError} /> : null}
          {payButton}
        </div>
      )}

      {showPaymentFrame && fincraInline ? (
        <FincraPaymentPanel onClose={checkout.onFincraClosed}>
          <FincraInlineCheckout
            key={fincraInline.reference}
            checkout={fincraInline}
            applicationId={applicationId}
            confirming={confirming}
            resume={fincraResume}
            onCompleted={checkout.onFincraCompleted}
            onClosed={checkout.onFincraClosed}
            onLaunchFailedChange={setFincraWindowFailed}
            onSession={checkout.onFincraInline}
            onHostedRedirect={checkout.onFincraRedirect}
            onError={checkout.onError}
          />
        </FincraPaymentPanel>
      ) : null}

      {showCheckoutCard && !showPaymentFrame && hasChoices ? (
        <div className="space-y-4">
          {checkoutError ? <CheckoutErrorAlert message={checkoutError} /> : null}
          {openSessionReset}
          {choiceCard}
          <div data-whatsapp-inline="">
            <PaymentWhatsAppHelp />
          </div>
        </div>
      ) : null}

      {showCheckoutCard && !showPaymentFrame && !hasChoices && (
        <div className="space-y-6 rounded-[12px] border-2 border-primary bg-primary/5 p-5 shadow-[0_8px_32px_rgba(1,32,49,0.08)] sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 tabIndex={-1} className="font-heading text-base! font-semibold md:text-lg!">{t("payment.completePaymentTitle")}</h2>
              {fincraWindowFailed || fincraHostedUrl || showFincraSummary ? null : (
                <p className="text-sm text-muted-foreground">
                  {embeddedUrl || fincraInline ? t("payment.completeInWidget") : t("payment.checkoutInProgress")}
                </p>
              )}
            </div>
            {countdown !== null && (
              <div className="bg-primary text-primary-foreground px-4 py-2 font-mono text-xl font-bold flex items-center gap-2">
                <span className="text-xs uppercase opacity-80">{t("payment.expiresLabel")}</span>
                {Math.floor(countdown / 60)}:{String(countdown % 60).padStart(2, "0")}
              </div>
            )}
          </div>

          {checkoutError ? <CheckoutErrorAlert message={checkoutError} /> : null}

          <p
            className={cn("text-muted-foreground text-sm", !confirming && "sr-only")}
            role="status"
            aria-live="polite"
          >
            {confirming ? t("payment.confirmingLeaveBlocked") : ""}
          </p>

          {sessionLoading && !embeddedUrl && !fincraInline && !fincraHostedUrl && !showPaddleRetry ? (
            <p className="text-muted-foreground text-sm" role="status">
              {t("payment.preparingCheckout")}
            </p>
          ) : null}

          {embeddedUrl && !hasChoices ? (
            <ZiinaEmbeddedCheckout
              embeddedUrl={embeddedUrl}
              applicationId={applicationId}
              confirming={confirming}
              onCompleted={checkout.onZiinaCompleted}
              onFailed={checkout.onZiinaFailed}
              onCanceled={checkout.onZiinaCanceled}
            />
          ) : null}

          {fincraHostedUrl ? (
            <FincraHostedFallback
              variant="opening"
              continueHref={fincraHostedUrl}
              copied={hostedLinkCopied}
              copyFailed={hostedCopyFailed}
              onCopyLink={() => void copyHostedLink()}
              previous={compact ? previousButton : null}
            />
          ) : null}

          {showFincraSummary ? (
            <div data-fincra-payment-summary="" className="flex flex-col gap-3 sm:flex-row">
              <ClientButton
                type="button"
                variant="outline"
                brand="white"
                className="h-12 sm:flex-1"
                disabled={confirming}
                onClick={() => onEditFincraDetails?.()}
              >
                {t("payment.editDetails")}
              </ClientButton>
              <ClientButton
                type="button"
                className="h-12 text-lg font-bold sm:flex-1"
                disabled={confirming}
                onClick={() => onTryFincraAgain?.()}
              >
                {t("payment.tryAgain")}
              </ClientButton>
            </div>
          ) : null}

          {fincraInline && !fincraHostedUrl && !showFincraSummary && !showPaymentFrame ? (
            <FincraInlineCheckout
              key={fincraInline.reference}
              checkout={fincraInline}
              applicationId={applicationId}
              confirming={confirming}
              resume={fincraResume}
              onCompleted={checkout.onFincraCompleted}
              onClosed={checkout.onFincraClosed}
              onLaunchFailedChange={setFincraWindowFailed}
              onSession={checkout.onFincraInline}
              onHostedRedirect={checkout.onFincraRedirect}
              onError={checkout.onError}
            />
          ) : null}
          {(fincraInline || fincraHostedUrl) && !showPaddleRetry ? <PaymentWhatsAppHelp /> : null}

          {showPaddleRetry ? <div className="flex-1">{payButton}</div> : null}

          <div className="flex w-full justify-start">
            <ClientButton
              type="button"
              variant="ghost"
              className="text-secondary hover:bg-accent hover:text-secondary h-11 min-h-11 w-fit max-w-full justify-start self-start px-0 text-base font-medium underline decoration-secondary/50 underline-offset-4"
              disabled={confirming || cancelLocked}
              aria-disabled={confirming || cancelLocked || undefined}
              title={confirming ? t("payment.confirmingLeaveBlocked") : undefined}
              onClick={requestCancel}
            >
              {t("payment.cancelAndReset")}
            </ClientButton>
          </div>
        </div>
      )}

      {onPrevious &&
      !showPaddleRetry &&
      !showPaymentFrame &&
      !(compact && fincraHostedUrl) &&
      (!showUnpaidPay || hasChoices) ? (
        <div className={cn(APPLY_PRIMARY_CTA_ROW_CLASS, "sm:justify-start")}>{previousButton}</div>
      ) : null}

      <CancelOpenCheckoutDialog
        open={leaveOpen}
        pending={leavePending}
        error={leaveError}
        confirmDisabled={confirming}
        onKeepPaying={() => {
          if (leavePending) return;
          setLeaveError(null);
          setLeaveOpen(false);
        }}
        onConfirm={() => void confirmLeave()}
      />

      {app.paymentStatus === "paid" && (
        <div className="bg-success/10 border border-success/30 p-5 flex items-center gap-3">
          <CheckCircle2 className="text-success size-6" />
          <div>
            <p className="text-success font-bold">{t("payment.paymentConfirmed")}</p>
            <p className="text-xs text-success/80 italic">{t("payment.paymentConfirmedDetail")}</p>
          </div>
        </div>
      )}
    </section>
  );
};
