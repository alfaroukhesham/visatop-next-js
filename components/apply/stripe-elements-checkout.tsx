"use client";

import { useEffect, useMemo, useRef, type ComponentProps, type FC, type ReactNode } from "react";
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
}

export const StripeExpressCheckoutSlot: FC<IStripeExpressCheckoutSlotProps> = ({ onError }) => {
  const t = useCustomerT();
  const checkoutState = useCheckoutElements();
  const checkoutRef = useRef(checkoutState);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    checkoutRef.current = checkoutState;
    onErrorRef.current = onError;
  }, [checkoutState, onError]);

  const confirmExpress = async (event: StripeExpressCheckoutElementConfirmEvent) => {
    const current = checkoutRef.current;
    if (current.type !== "success") {
      onErrorRef.current(t("checkout.errors.failedDot"));
      return;
    }
    const result = await current.checkout.confirm({
      expressCheckoutConfirmEvent: event,
      redirect: "always",
    });
    if (result.type === "error") onErrorRef.current(result.error.message);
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
  const loadError = checkoutState.type === "error" ? checkoutState.error.message : null;

  useEffect(() => {
    checkoutRef.current = checkoutState;
    onErrorRef.current = onError;
  }, [checkoutState, onError]);

  useEffect(() => {
    if (loadError) onErrorRef.current(loadError);
  }, [loadError]);

  const place = (selection: TPaymentChoiceSelection) => {
    if (selection.provider !== "stripe") {
      onOtherProvider(selection);
      return;
    }
    void (async () => {
      const current = checkoutRef.current;
      if (current.type !== "success") {
        onError(current.type === "error" ? current.error.message : t("checkout.errors.failedDot"));
        return;
      }
      onPayingChange?.(true);
      try {
        const result = await current.checkout.confirm({ redirect: "always" });
        if (result.type === "error") onError(result.error.message);
      } finally {
        onPayingChange?.(false);
      }
    })();
  };

  return (
    <PaymentProviderChoice
      {...rest}
      paying={checkoutState.type === "loading"}
      expressCheckout={<StripeExpressCheckoutSlot onError={onError} />}
      stripeForm={<StripePaymentElementSlot />}
      onPlaceOrder={place}
    />
  );
};
