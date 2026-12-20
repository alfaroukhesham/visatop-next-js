export type TCheckoutPayMethod = "card" | "link" | "ziina" | "apple_pay" | "google_pay";

export const MOBILE_CHECKOUT_MEDIA_QUERY = "(max-width: 1024px)";

/**
 * Card top at or under this offset counts as the payment view.
 * The compact step line sits above the card, so the card itself lands around 84px after the jump.
 */
export const PAYMENT_VIEW_REACHED_TOP_PX = 160;

export const STICKY_PLACE_ORDER_PX = 67;

export const showMobileStickyPlaceOrder = (input: {
  mobile: boolean;
  paymentReached: boolean;
  placeOrderFullyVisible: boolean;
  method: TCheckoutPayMethod;
  confirming: boolean;
}): boolean =>
  input.mobile &&
  input.paymentReached &&
  !input.placeOrderFullyVisible &&
  !input.confirming &&
  (input.method === "card" || input.method === "ziina");

/** True while any part of Place order is inside the viewport. The sticky bar stays hidden then, so only one button shows. */
export const placeOrderFullyInView = (
  rect: { top: number; bottom: number; height: number },
  viewTop: number,
  viewBottom: number,
): boolean => rect.height > 0 && rect.bottom > viewTop + 1 && rect.top < viewBottom - 1;

export const keyboardOffsetPx = (
  viewport: { height: number; offsetTop: number } | null,
  innerHeight: number,
): number => {
  if (!viewport) return 0;
  return Math.max(0, Math.round(innerHeight - viewport.height - viewport.offsetTop));
};

export const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Scrolls to the target. Reduced motion jumps. Calls onDone once the scroll ends. */
const scrollElement = (element: HTMLElement, behavior: ScrollBehavior): void => {
  if (typeof element.scrollIntoView !== "function") return;
  element.scrollIntoView({ behavior, block: "start" });
};

export const scrollToTarget = (element: HTMLElement, onDone: () => void): void => {
  if (prefersReducedMotion()) {
    scrollElement(element, "auto");
    onDone();
    return;
  }
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    document.removeEventListener("scrollend", finish);
    onDone();
  };
  document.addEventListener("scrollend", finish);
  window.setTimeout(finish, 700);
  scrollElement(element, "smooth");
};
