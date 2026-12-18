"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type FC,
  type ReactNode,
} from "react";
import { loadStripe, type StripeExpressCheckoutElementConfirmEvent } from "@stripe/stripe-js";
import {
  CheckoutElementsProvider,
  ExpressCheckoutElement,
  PaymentElement,
  useCheckoutElements,
} from "@stripe/react-stripe-js/checkout";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import {
  PaymentProviderChoice,
  useExpressChargeAllowed,
  type TPaymentChoiceSelection,
} from "@/components/apply/payment-provider-choice";

interface IStripeElementsCheckoutProps {
  publishableKey: string;
  clientSecret: string;
  children: ReactNode;
}

export const StripeElementsCheckout: FC<IStripeElementsCheckoutProps> = ({
  publishableKey,
  clientSecret,
  children,
}) => {
  const stripePromise = useMemo(() => loadStripe(publishableKey), [publishableKey]);
  return (
    <CheckoutElementsProvider stripe={stripePromise} options={{ clientSecret }}>
      {children}
    </CheckoutElementsProvider>
  );
};

interface IStripeExpressCheckoutSlotProps {
  onError: (message: string) => void;
  termsAccepted: boolean;
  onTermsRejected: () => void;
  /** Returns false when a confirm is already in flight. */
  onChargeStart: () => boolean;
  onChargeEnd: () => void;
}

export const StripeExpressCheckoutSlot: FC<IStripeExpressCheckoutSlotProps> = ({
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

  useLayoutEffect(() => {
    linkCanChargeRef.current = linkCanCharge;
  }, [linkCanCharge]);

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
    const current = checkoutRef.current;
    if (current.type !== "success") {
      onChargeEndRef.current();
      refuseExpress(event);
      onErrorRef.current(t("checkout.errors.failedDot"));
      return;
    }
    try {
      const result = await current.checkout.confirm({
        expressCheckoutConfirmEvent: event,
        redirect: "always",
      });
      if (result.type === "error") {
        onChargeEndRef.current();
        onErrorRef.current(result.error.message);
      }
    } catch {
      onChargeEndRef.current();
      onErrorRef.current(t("checkout.errors.failedDot"));
    }
  };

  if (checkoutState.type !== "success") {
    return <div className="min-h-11 w-full min-w-0" data-testid="stripe-express-checkout" />;
  }

  return (
    <div className="min-h-11 w-full min-w-0" data-testid="stripe-express-checkout">
      <ExpressCheckoutElement onConfirm={(event) => void confirmExpress(event)} />
    </div>
  );
};

export const StripePaymentElementSlot: FC = () => {
  const checkoutState = useCheckoutElements();
  if (checkoutState.type !== "success") {
    return <div className="min-h-24 w-full min-w-0" data-testid="stripe-payment-element" />;
  }
  return (
    <div className="min-h-24 w-full min-w-0" data-testid="stripe-payment-element">
      <PaymentElement />
    </div>
  );
};

type TChoiceProps = Omit<
  ComponentProps<typeof PaymentProviderChoice>,
  "onPlaceOrder" | "expressCheckout" | "stripeForm" | "paying"
>;

interface IStripeSessionChoiceProps extends TChoiceProps {
  onError: (message: string) => void;
  onOtherProvider: (selection: TPaymentChoiceSelection) => void;
  onPayingChange?: (paying: boolean) => void;
}

export const StripeSessionChoice: FC<IStripeSessionChoiceProps> = ({
  onError,
  onOtherProvider,
  onPayingChange,
  ...rest
}) => {
  const t = useCustomerT();
  const checkoutState = useCheckoutElements();
  const checkoutRef = useRef(checkoutState);
  const onErrorRef = useRef(onError);
  const onBackRef = useRef(rest.onBack);
  const chargeRef = useRef(false);
  const [chargePending, setChargePending] = useState(false);
  const loadError = checkoutState.type === "error" ? checkoutState.error.message : null;

  useEffect(() => {
    checkoutRef.current = checkoutState;
    onErrorRef.current = onError;
    onBackRef.current = rest.onBack;
  }, [checkoutState, onError, rest.onBack]);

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
    if (!startCharge()) return;
    void (async () => {
      const current = checkoutRef.current;
      if (current.type !== "success") {
        endCharge();
        onError(current.type === "error" ? current.error.message : t("checkout.errors.failedDot"));
        return;
      }
      try {
        const result = await current.checkout.confirm({ redirect: "always" });
        if (result.type === "error") {
          endCharge();
          onError(result.error.message);
        }
      } catch {
        endCharge();
        onError(t("checkout.errors.failedDot"));
      }
    })();
  };

  return (
    <PaymentProviderChoice
      {...rest}
      paying={checkoutState.type === "loading"}
      confirming={Boolean(rest.confirming) || chargePending}
      expressCheckout={
        <StripeExpressCheckoutSlot
          onError={onError}
          termsAccepted={rest.termsAccepted}
          onTermsRejected={() => rest.onTermsError(t("checkout.errors.termsRequired"))}
          onChargeStart={startCharge}
          onChargeEnd={endCharge}
        />
      }
      stripeForm={<StripePaymentElementSlot />}
      onPlaceOrder={place}
      onBack={() => {
        if (chargeRef.current) return;
        onBackRef.current();
      }}
    />
  );
};
