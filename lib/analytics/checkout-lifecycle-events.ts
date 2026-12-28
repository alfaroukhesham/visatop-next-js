/** First-party checkout page / Stripe / lifecycle events. Stored as text on analytics_funnel_event. */
export const CHECKOUT_LIFECYCLE_EVENTS = {
  paymentPageLoaded: "payment_page_loaded",
  paymentPageReopened: "payment_page_reopened",
  paymentFormReady: "payment_form_ready",
  paymentInputStarted: "payment_input_started",
  paymentFormCompleted: "payment_form_completed",
  paymentSubmitClicked: "payment_submit_clicked",
  checkoutLeft: "checkout_left",
  checkoutClosed: "checkout_closed",
  checkoutHidden: "checkout_hidden",
  checkoutReturned: "checkout_returned",
} as const;

export type TCheckoutLifecycleEvent =
  (typeof CHECKOUT_LIFECYCLE_EVENTS)[keyof typeof CHECKOUT_LIFECYCLE_EVENTS];

const CHECKOUT_LIFECYCLE_EVENT_SET = new Set<string>(Object.values(CHECKOUT_LIFECYCLE_EVENTS));

export const isCheckoutLifecycleFunnelEvent = (
  eventName: string,
): eventName is TCheckoutLifecycleEvent => CHECKOUT_LIFECYCLE_EVENT_SET.has(eventName);

export const CHECKOUT_LIFECYCLE_LABELS: Record<TCheckoutLifecycleEvent, string> = {
  payment_page_loaded: "Payment page loaded",
  payment_page_reopened: "Payment page reopened",
  payment_form_ready: "Payment form ready",
  payment_input_started: "Payment input started",
  payment_form_completed: "Payment form completed",
  payment_submit_clicked: "Payment submit clicked",
  checkout_left: "Checkout left",
  checkout_closed: "Checkout closed",
  checkout_hidden: "Checkout tab hidden",
  checkout_returned: "Checkout tab returned",
};
