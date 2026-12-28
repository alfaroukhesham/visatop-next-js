import { CHECKOUT_LIFECYCLE_EVENTS } from "@/lib/analytics/checkout-lifecycle-events";
import {
  sanitizeCheckoutPaymentMethodType,
  type TCheckoutPaymentMethodType,
} from "@/lib/analytics/checkout-lifecycle-metadata";

export type TStripePaymentElementTrackState = {
  ready: boolean;
  inputStarted: boolean;
  completed: boolean;
};

export type TStripePaymentElementTrackSignal =
  | { type: "ready" }
  | { type: "focus" }
  | {
      type: "change";
      empty: boolean;
      complete: boolean;
      paymentMethodType?: string | null;
    };

export type TStripePaymentElementTrackDecision = {
  next: TStripePaymentElementTrackState;
  eventName: string | null;
  paymentMethodType: TCheckoutPaymentMethodType | null;
};

export const stripePaymentElementTrackingDecision = (
  state: TStripePaymentElementTrackState,
  signal: TStripePaymentElementTrackSignal,
): TStripePaymentElementTrackDecision => {
  const paymentMethodType =
    signal.type === "change" ? sanitizeCheckoutPaymentMethodType(signal.paymentMethodType) ?? null : null;

  if (signal.type === "ready") {
    if (state.ready) {
      return { next: state, eventName: null, paymentMethodType: null };
    }
    return {
      next: { ...state, ready: true },
      eventName: CHECKOUT_LIFECYCLE_EVENTS.paymentFormReady,
      paymentMethodType: null,
    };
  }

  if (signal.type === "focus") {
    if (state.inputStarted) {
      return { next: state, eventName: null, paymentMethodType: null };
    }
    return {
      next: { ...state, inputStarted: true },
      eventName: CHECKOUT_LIFECYCLE_EVENTS.paymentInputStarted,
      paymentMethodType: null,
    };
  }

  if (!signal.empty && !state.inputStarted) {
    return {
      next: { ...state, inputStarted: true },
      eventName: CHECKOUT_LIFECYCLE_EVENTS.paymentInputStarted,
      paymentMethodType,
    };
  }

  if (signal.complete && !state.completed) {
    return {
      next: { ...state, inputStarted: true, completed: true },
      eventName: CHECKOUT_LIFECYCLE_EVENTS.paymentFormCompleted,
      paymentMethodType,
    };
  }

  return { next: state, eventName: null, paymentMethodType };
};
