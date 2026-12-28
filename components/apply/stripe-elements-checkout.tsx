"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type FC,
  type ReactNode,
} from "react";
import {
  loadStripe,
  type StripeCheckoutExpressCheckoutElementOptions,
  type StripeCheckoutPaymentElementOptions,
  type StripeExpressCheckoutElementConfirmEvent,
  type StripeExpressCheckoutElementReadyEvent,
  type StripePaymentElement,
  type StripePaymentElementChangeEvent,
} from "@stripe/stripe-js";
import {
  CheckoutElementsProvider,
  ExpressCheckoutElement,
  PaymentElement,
  useCheckoutElements,
  type StripeUseCheckoutElementsResult,
} from "@stripe/react-stripe-js/checkout";
import { revealCheckoutTerms } from "@/components/apply/checkout-terms-checkbox";
import { useCustomerLocale, useCustomerT } from "@/components/client/customer-i18n-provider";
import { stripeElementLocale } from "@/lib/payments/stripe-element-locale";
import {
  PaymentProviderChoice,
  useExpressChargeAllowed,
  type TExpressCheckoutMode,
  type TPaymentChoiceSelection,
} from "@/components/apply/payment-provider-choice";
import { CHECKOUT_LIFECYCLE_EVENTS } from "@/lib/analytics/checkout-lifecycle-events";
import {
  clearCheckoutPaymentSubmitted,
  markCheckoutFormCompleted,
  markCheckoutInputStarted,
  markCheckoutPaymentSubmitted,
  sendCheckoutLifecycleEvent,
} from "@/lib/analytics/checkout-lifecycle-client";
import {
  stripePaymentElementTrackingDecision,
  type TStripePaymentElementTrackState,
} from "@/lib/analytics/stripe-payment-element-tracking";

interface IStripeElementsCheckoutProps {
  publishableKey: string;
  clientSecret: string;
  children: ReactNode;
}

/** Stripe's Link iframe starts at this placeholder and stays there if the first measure is discarded. */
const EXPRESS_BUTTON_PX = 44;

/** Stable identity so CheckoutElementsProvider does not re-run init on every parent render. */
const checkoutOptions = (clientSecret: string) => ({ clientSecret });

/** Stable identity so the Payment Element mount effect does not see a fresh `{}` each render. */
const STRIPE_PAYMENT_ELEMENT_OPTIONS: StripeCheckoutPaymentElementOptions = {
  wallets: { applePay: "never", googlePay: "never" },
};

export const expressCheckoutPaymentMethods = (mode: TExpressCheckoutMode) => {
  if (mode === "apple_pay") return { applePay: "always" as const, googlePay: "never" as const, link: "never" as const };
  if (mode === "google_pay") return { applePay: "never" as const, googlePay: "always" as const, link: "never" as const };
  return { applePay: "never" as const, googlePay: "never" as const, link: "auto" as const };
};

/** Partial on purpose: the checkout type lists every key, and unused keys must stay unset. */
const expressCheckoutOptions = (mode: TExpressCheckoutMode): StripeCheckoutExpressCheckoutElementOptions =>
  ({
    buttonHeight: EXPRESS_BUTTON_PX,
    paymentMethods: expressCheckoutPaymentMethods(mode),
  }) as StripeCheckoutExpressCheckoutElementOptions;

const readFrameSize = (frame: HTMLIFrameElement): { width: number; height: number } => {
  const box = frame.getBoundingClientRect();
  const styledWidth = Number.parseFloat(frame.style.width);
  const styledHeight = Number.parseFloat(frame.style.height);
  const styledMinHeight = Number.parseFloat(frame.style.minHeight);
  const heightFromStyle = Math.max(
    Number.isFinite(styledHeight) ? styledHeight : 0,
    Number.isFinite(styledMinHeight) ? styledMinHeight : 0,
  );
  return {
    width: box.width > 0 ? box.width : Number.isFinite(styledWidth) ? styledWidth : 0,
    height: box.height > 0 ? box.height : heightFromStyle,
  };
};

const expandedFrames = new WeakSet<HTMLElement>();

const ensureButtonHeight = (node: HTMLElement) => {
  if (expandedFrames.has(node)) return;
  expandedFrames.add(node);
  node.style.minHeight = `${EXPRESS_BUTTON_PX}px`;
};

const hasExpressWallet = (methods: StripeExpressCheckoutElementReadyEvent["availablePaymentMethods"]) =>
  Boolean(methods && Object.values(methods).some(Boolean));

const hostHasCollapsedExpressFrame = (host: HTMLElement | null) => {
  if (!host) return false;
  for (const frame of host.querySelectorAll("iframe")) {
    const { width, height } = readFrameSize(frame);
    if (width >= 8 && height > 0 && height < 40) return true;
  }
  return false;
};

/** A visible Express Checkout iframe under 40px is Stripe's collapsed placeholder, not an empty wallet row. */
const expandCollapsedExpressFrame = (host: HTMLElement, walletsAvailable: boolean) => {
  if (!walletsAvailable) return;
  for (const frame of host.querySelectorAll("iframe")) {
    const { width, height } = readFrameSize(frame);
    if (width < 8 || height <= 0 || height >= 40) continue;
    ensureButtonHeight(frame);
    let node = frame.parentElement;
    while (node && node !== host) {
      const nodeHeight = node.getBoundingClientRect().height || Number.parseFloat(node.style.height) || 0;
      if (nodeHeight > 0 && nodeHeight < 40) ensureButtonHeight(node);
      node = node.parentElement;
    }
  }
};

export const StripeElementsCheckout: FC<IStripeElementsCheckoutProps> = ({
  publishableKey,
  clientSecret,
  children,
}) => {
  // Checkout elementsOptions only accepts appearance, loader, fonts, and syncAddressCheckbox.
  // Stripe(publishableKey, { locale }) is what localizes Elements created from this instance.
  const locale = stripeElementLocale(useCustomerLocale());
  const stripePromise = useMemo(
    () => loadStripe(publishableKey, { locale }),
    [locale, publishableKey],
  );
  const options = useMemo(() => checkoutOptions(clientSecret), [clientSecret]);
  return (
    <CheckoutElementsProvider stripe={stripePromise} options={options}>
      {children}
    </CheckoutElementsProvider>
  );
};

interface IStripeExpressCheckoutSlotProps {
  applicationId: string;
  mode?: TExpressCheckoutMode;
  onError: (message: string) => void;
  termsAccepted: boolean;
  onTermsRejected: () => void;
  /** Returns false when a confirm is already in flight. */
  onChargeStart: () => boolean;
  onChargeEnd: () => void;
}

export const StripeExpressCheckoutSlot: FC<IStripeExpressCheckoutSlotProps> = ({
  applicationId,
  mode = "link",
  onError,
  termsAccepted,
  onTermsRejected,
  onChargeStart,
  onChargeEnd,
}) => {
  const t = useCustomerT();
  const checkoutState = useCheckoutElements();
  const checkoutRef = useRef(checkoutState);
  const onErrorRef = useRef(onError);
  const termsAcceptedRef = useRef(termsAccepted);
  const onTermsRejectedRef = useRef(onTermsRejected);
  const onChargeStartRef = useRef(onChargeStart);
  const onChargeEndRef = useRef(onChargeEnd);
  const linkCanCharge = useExpressChargeAllowed();
  const linkCanChargeRef = useRef(linkCanCharge);
  const hostRef = useRef<HTMLDivElement>(null);
  const walletsAvailableRef = useRef(false);
  const [chargeGate, setChargeGate] = useState(linkCanCharge);
  const [mountKey, setMountKey] = useState(0);
  const [sawMount, setSawMount] = useState(false);
  const [mountedWhileClosed, setMountedWhileClosed] = useState(false);
  const [frameCollapsed, setFrameCollapsed] = useState(false);
  const elementMounted = checkoutState.type === "success";
  // Continue payment mounts Link while the charge gate is still inert. Remember that
  // mount, and replace it once when the gate opens. A later close/open (Ziina, a failed
  // confirm) keeps the element that Stripe already measured.
  if (!elementMounted) {
    if (sawMount) setSawMount(false);
    if (mountedWhileClosed) setMountedWhileClosed(false);
    if (frameCollapsed) setFrameCollapsed(false);
  } else if (!sawMount) {
    setSawMount(true);
    setMountedWhileClosed(!linkCanCharge);
  }
  if (linkCanCharge !== chargeGate) {
    const remount = linkCanCharge && (mountedWhileClosed || frameCollapsed);
    setChargeGate(linkCanCharge);
    if (remount) {
      setMountedWhileClosed(false);
      setMountKey((key) => key + 1);
    }
  }

  const onExpressReady = useCallback((event: StripeExpressCheckoutElementReadyEvent) => {
    const walletsAvailable = hasExpressWallet(event.availablePaymentMethods);
    walletsAvailableRef.current = walletsAvailable;
    const host = hostRef.current;
    if (!host) return;
    expandCollapsedExpressFrame(host, walletsAvailable);
    const collapsed = hostHasCollapsedExpressFrame(host);
    setFrameCollapsed((current) => (current === collapsed ? current : collapsed));
  }, []);

  useLayoutEffect(() => {
    linkCanChargeRef.current = linkCanCharge;
  }, [linkCanCharge]);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host || checkoutState.type !== "success") return;
    const fix = () => expandCollapsedExpressFrame(host, walletsAvailableRef.current);
    fix();
    const observer = new MutationObserver(fix);
    observer.observe(host, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
    return () => observer.disconnect();
  }, [checkoutState.type, mountKey]);

  useEffect(() => {
    checkoutRef.current = checkoutState;
    onErrorRef.current = onError;
    termsAcceptedRef.current = termsAccepted;
    onTermsRejectedRef.current = onTermsRejected;
    onChargeStartRef.current = onChargeStart;
    onChargeEndRef.current = onChargeEnd;
  }, [checkoutState, onChargeEnd, onChargeStart, onError, onTermsRejected, termsAccepted]);

  const refuseExpress = (event: StripeExpressCheckoutElementConfirmEvent) => {
    event.paymentFailed({ reason: "fail" });
  };

  const confirmExpress = async (event: StripeExpressCheckoutElementConfirmEvent) => {
    if (!linkCanChargeRef.current) {
      refuseExpress(event);
      return;
    }
    if (!termsAcceptedRef.current) {
      onTermsRejectedRef.current();
      refuseExpress(event);
      return;
    }
    if (!onChargeStartRef.current()) {
      refuseExpress(event);
      return;
    }
    sendCheckoutLifecycleEvent(CHECKOUT_LIFECYCLE_EVENTS.paymentSubmitClicked, { applicationId });
    const current = checkoutRef.current;
    if (current.type !== "success") {
      onChargeEndRef.current();
      refuseExpress(event);
      onErrorRef.current(t("checkout.errors.failedDot"));
      return;
    }
    try {
      markCheckoutPaymentSubmitted();
      const result = await current.checkout.confirm({
        expressCheckoutConfirmEvent: event,
        redirect: "always",
      });
      if (result.type === "error") {
        clearCheckoutPaymentSubmitted();
        onChargeEndRef.current();
        onErrorRef.current(result.error.message);
      }
    } catch {
      clearCheckoutPaymentSubmitted();
      onChargeEndRef.current();
      onErrorRef.current(t("checkout.errors.failedDot"));
    }
  };

  return (
    <div ref={hostRef} className="min-h-11 w-full min-w-0" data-testid="stripe-express-checkout">
      {checkoutState.type === "success" ? (
        <ExpressCheckoutElement
          key={`${mode}-${mountKey}`}
          options={expressCheckoutOptions(mode)}
          onReady={onExpressReady}
          onConfirm={(event) => void confirmExpress(event)}
        />
      ) : null}
    </div>
  );
};

interface IStripePaymentElementSlotProps {
  applicationId: string;
  onCardCompleteChange: (complete: boolean) => void;
}

export const StripePaymentElementSlot: FC<IStripePaymentElementSlotProps> = ({
  applicationId,
  onCardCompleteChange,
}) => {
  const onCardCompleteChangeRef = useRef(onCardCompleteChange);
  const paymentElementRef = useRef<StripePaymentElement | null>(null);
  const trackStateRef = useRef<TStripePaymentElementTrackState>({
    ready: false,
    inputStarted: false,
    completed: false,
  });
  useLayoutEffect(() => {
    onCardCompleteChangeRef.current = onCardCompleteChange;
  }, [onCardCompleteChange]);

  const emitTrack = useCallback(
    (signal: Parameters<typeof stripePaymentElementTrackingDecision>[1]) => {
      const decision = stripePaymentElementTrackingDecision(trackStateRef.current, signal);
      trackStateRef.current = decision.next;
      if (!decision.eventName) return;
      if (decision.eventName === CHECKOUT_LIFECYCLE_EVENTS.paymentInputStarted) {
        markCheckoutInputStarted(decision.paymentMethodType);
      }
      if (decision.eventName === CHECKOUT_LIFECYCLE_EVENTS.paymentFormCompleted) {
        markCheckoutFormCompleted();
      }
      sendCheckoutLifecycleEvent(decision.eventName, {
        applicationId,
        paymentMethodType: decision.paymentMethodType,
      });
      if (
        signal.type === "change" &&
        signal.complete &&
        decision.eventName === CHECKOUT_LIFECYCLE_EVENTS.paymentInputStarted
      ) {
        const completed = stripePaymentElementTrackingDecision(trackStateRef.current, signal);
        trackStateRef.current = completed.next;
        if (completed.eventName === CHECKOUT_LIFECYCLE_EVENTS.paymentFormCompleted) {
          markCheckoutFormCompleted();
          sendCheckoutLifecycleEvent(completed.eventName, {
            applicationId,
            paymentMethodType: completed.paymentMethodType,
          });
        }
      }
    },
    [applicationId],
  );

  const onChange = useCallback(
    (event: StripePaymentElementChangeEvent) => {
      onCardCompleteChangeRef.current(event.complete);
      emitTrack({
        type: "change",
        empty: event.empty,
        complete: event.complete,
        paymentMethodType: event.value?.type ?? null,
      });
    },
    [emitTrack],
  );
  const onFocus = useCallback(() => {
    emitTrack({ type: "focus" });
  }, [emitTrack]);
  const onReady = useCallback(
    (element: StripePaymentElement) => {
      paymentElementRef.current = element;
      emitTrack({ type: "ready" });
      element.on("focus", onFocus);
    },
    [emitTrack, onFocus],
  );
  useLayoutEffect(() => {
    return () => {
      onCardCompleteChangeRef.current(false);
    };
  }, []);
  useLayoutEffect(() => {
    return () => {
      paymentElementRef.current?.off("focus", onFocus);
      paymentElementRef.current = null;
    };
  }, [onFocus]);
  return (
    <div className="min-h-24 w-full min-w-0" data-testid="stripe-payment-element">
      <PaymentElement
        options={STRIPE_PAYMENT_ELEMENT_OPTIONS}
        onChange={onChange}
        onReady={onReady}
      />
    </div>
  );
};

type TStripePhase = "loading" | "success" | "error";

/** Writes the latest checkout snapshot without re-rendering the payment card on every session change. */
const CheckoutSnapshotWriter: FC<{
  snapshotRef: { current: StripeUseCheckoutElementsResult };
  onPhase: (phase: TStripePhase, message: string | null) => void;
}> = ({ snapshotRef, onPhase }) => {
  const checkoutState = useCheckoutElements();
  const onPhaseRef = useRef(onPhase);
  useLayoutEffect(() => {
    onPhaseRef.current = onPhase;
  }, [onPhase]);
  const phase = checkoutState.type;
  const message = checkoutState.type === "error" ? checkoutState.error.message : null;
  useLayoutEffect(() => {
    snapshotRef.current = checkoutState;
    onPhaseRef.current(phase, message);
  }, [checkoutState, message, phase, snapshotRef]);
  return null;
};

type TChoiceProps = Omit<
  ComponentProps<typeof PaymentProviderChoice>,
  "onPlaceOrder" | "expressCheckout" | "stripeForm" | "paying"
>;

interface IStripeSessionChoiceProps extends TChoiceProps {
  applicationId: string;
  onError: (message: string) => void;
  onOtherProvider: (selection: TPaymentChoiceSelection) => void;
  onPayingChange?: (paying: boolean) => void;
}

export const StripeSessionChoice: FC<IStripeSessionChoiceProps> = ({
  applicationId,
  onError,
  onOtherProvider,
  onPayingChange,
  ...rest
}) => {
  const t = useCustomerT();
  const checkoutRef = useRef<StripeUseCheckoutElementsResult>({ type: "loading" });
  const onErrorRef = useRef(onError);
  const cardCompleteRef = useRef(false);
  const chargeRef = useRef(false);
  const [chargePending, setChargePending] = useState(false);
  const [stripePhase, setStripePhase] = useState<TStripePhase>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expressMode, setExpressMode] = useState<TExpressCheckoutMode>(
    rest.initialMethod === "apple_pay" || rest.initialMethod === "google_pay" ? rest.initialMethod : "link",
  );

  useLayoutEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const onPhase = useCallback((phase: TStripePhase, message: string | null) => {
    setStripePhase((current) => (current === phase ? current : phase));
    setLoadError((current) => (current === message ? current : message));
  }, []);

  const onCardCompleteChange = useCallback((complete: boolean) => {
    cardCompleteRef.current = complete;
  }, []);

  useEffect(() => {
    if (loadError) onErrorRef.current(loadError);
  }, [loadError]);

  const startCharge = () => {
    if (chargeRef.current) return false;
    chargeRef.current = true;
    setChargePending(true);
    onPayingChange?.(true);
    return true;
  };

  const endCharge = () => {
    chargeRef.current = false;
    setChargePending(false);
    onPayingChange?.(false);
  };

  const place = (selection: TPaymentChoiceSelection) => {
    if (chargeRef.current) return;
    if (selection.provider !== "stripe") {
      onOtherProvider(selection);
      return;
    }
    if (stripePhase !== "success") return;
    sendCheckoutLifecycleEvent(CHECKOUT_LIFECYCLE_EVENTS.paymentSubmitClicked, { applicationId });
    if (!startCharge()) return;
    void (async () => {
      const current = checkoutRef.current;
      if (current.type !== "success") {
        endCharge();
        onError(current.type === "error" ? current.error.message : t("checkout.errors.failedDot"));
        return;
      }
      try {
        // Always validate first. A remounted Payment Element can leave cardCompleteRef stale,
        // and confirm({ redirect: "always" }) leaves the page when the card is empty.
        const validation = await current.checkout.validateElements();
        if (validation.type === "error") {
          endCharge();
          onError(t("payment.cardDetailsRequired"));
          return;
        }
        markCheckoutPaymentSubmitted();
        const result = await current.checkout.confirm({ redirect: "always" });
        if (result.type === "error") {
          clearCheckoutPaymentSubmitted();
          endCharge();
          onError(result.error.message);
        }
      } catch {
        clearCheckoutPaymentSubmitted();
        endCharge();
        onError(t("checkout.errors.failedDot"));
      }
    })();
  };

  return (
    <>
      <CheckoutSnapshotWriter snapshotRef={checkoutRef} onPhase={onPhase} />
      <PaymentProviderChoice
        {...rest}
        paying={stripePhase === "loading"}
        confirming={Boolean(rest.confirming) || chargePending}
        stripeCheckout={stripePhase === "success" ? "ready" : "loading"}
        onExpressModeChange={setExpressMode}
        expressCheckout={
          <StripeExpressCheckoutSlot
            applicationId={applicationId}
            mode={expressMode}
            onError={onError}
            termsAccepted={rest.termsAccepted}
            onTermsRejected={() => {
              rest.onTermsError(t("checkout.errors.termsRequired"));
              revealCheckoutTerms();
            }}
            onChargeStart={startCharge}
            onChargeEnd={endCharge}
          />
        }
        stripeForm={
          stripePhase === "success" ? (
            <StripePaymentElementSlot
              applicationId={applicationId}
              onCardCompleteChange={onCardCompleteChange}
            />
          ) : (
            <div className="min-h-24 w-full min-w-0" data-testid="stripe-payment-element" />
          )
        }
        onPlaceOrder={place}
      />
    </>
  );
};
