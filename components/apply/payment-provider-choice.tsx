"use client";

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FC,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { ClientButton } from "@/components/client/client-button";
import { useCustomerLocale, useCustomerT } from "@/components/client/customer-i18n-provider";
import { CheckoutTermsCheckbox, revealCheckoutTerms } from "@/components/apply/checkout-terms-checkbox";
import { usePaymentDisplayCurrency } from "@/components/apply/payment-display-currency";
import {
  ApplePayMark,
  CardNetworkMarks,
  GooglePayMark,
  ZiinaMark,
} from "@/components/apply/payment-method-marks";
import type { TPublicPaymentChoice } from "@/lib/applications/public-application";
import { formatMinorAmount } from "@/lib/apply/checkout-extras-ui";
import {
  keyboardOffsetPx,
  MOBILE_CHECKOUT_MEDIA_QUERY,
  PAYMENT_VIEW_REACHED_TOP_PX,
  placeOrderFullyInView,
  showMobileStickyPlaceOrder,
  STICKY_PLACE_ORDER_PX,
  type TCheckoutPayMethod,
} from "@/lib/apply/mobile-checkout-submit";
import { formatLocalCheckoutCurrencyName } from "@/lib/payments/local-checkout-config";
import { resolveJourneyChargeCurrency } from "@/lib/payments/journey-charge-currency";
import { useNarrowViewport } from "@/lib/client/use-narrow-viewport";
import { cn } from "@/lib/utils";

export type TPaymentChoiceSelection = {
  provider: "stripe" | "ziina";
  currency: string;
};

export type TExpressCheckoutMode = "link" | "apple_pay" | "google_pay";

export type TCheckoutWallets = {
  applePay: boolean;
  googlePay: boolean;
};

interface IPaymentProviderChoiceProps {
  choices: TPublicPaymentChoice[];
  /** Currency chosen at the start of the journey. The server charges this, with the provider rules. */
  catalogCurrency?: string | null;
  termsAccepted: boolean;
  onTermsAcceptedChange: (accepted: boolean) => void;
  termsError: string | null;
  onTermsError: (message: string | null) => void;
  paying?: boolean;
  confirming?: boolean;
  /** True while checkout cancel is in flight. Disables Back and Place order. */
  cancelLocked?: boolean;
  /** A saved checkout exists. The secure form stays closed until the applicant continues. */
  resume?: boolean;
  /** Open checkout. Place order continues this provider and currency. */
  lockedSelection?: TPaymentChoiceSelection | null;
  /** Restores the radios after the choice card remounts for a new Checkout Session. */
  initialSelection?: TPaymentChoiceSelection | null;
  /**
   * Currency of the open Stripe Checkout Session. The card form stays on that currency.
   * Ziina can still be chosen.
   */
  sessionCurrency?: string | null;
  /** Stripe Express Checkout. Link only, unless a wallet row is open. */
  expressCheckout?: ReactNode;
  stripeForm?: ReactNode;
  ziinaForm?: ReactNode;
  /**
   * Stripe card form readiness. "loading" disables Place order.
   * With no card element mounted, Place order stays available so a failed session start can be retried.
   */
  stripeCheckout?: "loading" | "ready";
  /** A provider frame (Ziina, Fincra) is already collecting payment. */
  hidePlaceOrder?: boolean;
  /** Ziina already shows the confirmed Previous control. A second Back would leave the same way. */
  hideBack?: boolean;
  /** Browser wallets. Hidden when omitted or false. */
  wallets?: TCheckoutWallets;
  onExpressModeChange?: (mode: TExpressCheckoutMode) => void;
  onPlaceOrder: (selection: TPaymentChoiceSelection) => void;
  onBack: () => void;
  onSelectionChange?: (selection: TPaymentChoiceSelection) => void;
}

const NO_WALLETS: TCheckoutWallets = { applePay: false, googlePay: false };

const WalletAvailabilityContext = createContext<TCheckoutWallets>(NO_WALLETS);

export const CheckoutWalletAvailability: FC<{ value: TCheckoutWallets; children: ReactNode }> = ({
  value,
  children,
}) => <WalletAvailabilityContext.Provider value={value}>{children}</WalletAvailabilityContext.Provider>;

/** Link confirms the open Stripe session. False while that session is not the total on screen, or while cancel is in flight. */
const ExpressChargeGateContext = createContext(true);

export const useExpressChargeAllowed = (): boolean => useContext(ExpressChargeGateContext);

const ExpressChargeGate: FC<{ canCharge: boolean; children: ReactNode }> = ({ canCharge, children }) => (
  <ExpressChargeGateContext.Provider value={canCharge}>{children}</ExpressChargeGateContext.Provider>
);

const payingCurrencyName = (code: string, locale: string): string => {
  const currency = code.trim().toUpperCase();
  if (locale === "ar" && currency === "USD") return "الدولار الأمريكي";
  if (locale === "ar" && currency === "AED") return "الدرهم الإماراتي";
  if (locale.startsWith("en") && currency === "USD") return "US Dollar";
  if (locale.startsWith("en") && currency === "AED") return "UAE Dirham";
  return formatLocalCheckoutCurrencyName(currency, locale);
};

const chargeFor = (
  choice: TPublicPaymentChoice | null,
  provider: "stripe" | "ziina",
  catalogCurrency: string | null | undefined,
): { currency: string; fellBackToUsd: boolean } => {
  if (!choice) return { currency: "USD", fellBackToUsd: false };
  if (!catalogCurrency?.trim()) return { currency: choice.defaultCurrency, fellBackToUsd: false };
  return resolveJourneyChargeCurrency({
    provider,
    catalogCurrency,
    chargeableCurrencies: choice.currencies.map((item) => item.code),
  });
};

const subscribeStickyLayout = (onChange: () => void): (() => void) => {
  window.addEventListener("scroll", onChange, { passive: true });
  window.addEventListener("resize", onChange);
  window.visualViewport?.addEventListener("resize", onChange, { passive: true });
  window.visualViewport?.addEventListener("scroll", onChange, { passive: true });
  return () => {
    window.removeEventListener("scroll", onChange);
    window.removeEventListener("resize", onChange);
    window.visualViewport?.removeEventListener("resize", onChange);
    window.visualViewport?.removeEventListener("scroll", onChange);
  };
};

const readStickySnapshot = (
  mobile: boolean,
  method: TCheckoutPayMethod,
  confirming: boolean,
  cardRef: RefObject<HTMLElement | null>,
  placeRef: RefObject<HTMLElement | null>,
): string => {
  if (!mobile || typeof window === "undefined") return "0:0";
  const card = cardRef.current;
  if (!card) return "0:0";
  const view = window.visualViewport;
  const viewTop = view?.offsetTop ?? 0;
  const viewBottom = viewTop + (view?.height ?? window.innerHeight);
  const place = placeRef.current;
  const placeRect = place?.getBoundingClientRect();
  const visible = showMobileStickyPlaceOrder({
    mobile: true,
    paymentReached: card.getBoundingClientRect().top <= PAYMENT_VIEW_REACHED_TOP_PX,
    placeOrderFullyVisible: placeRect ? placeOrderFullyInView(placeRect, viewTop, viewBottom) : false,
    method,
    confirming,
  });
  return `${visible ? "1" : "0"}:${keyboardOffsetPx(view, window.innerHeight)}`;
};

const useStickyPlaceOrder = (
  mobile: boolean,
  method: TCheckoutPayMethod,
  confirming: boolean,
  cardRef: RefObject<HTMLElement | null>,
  placeRef: RefObject<HTMLElement | null>,
): { visible: boolean; keyboardOffset: number } => {
  const snapshot = useSyncExternalStore(
    subscribeStickyLayout,
    () => readStickySnapshot(mobile, method, confirming, cardRef, placeRef),
    () => "0:0",
  );
  const [visibleFlag, offset = "0"] = snapshot.split(":");
  return { visible: visibleFlag === "1", keyboardOffset: Number(offset) || 0 };
};

export const PaymentProviderChoice: FC<IPaymentProviderChoiceProps> = ({
  choices,
  catalogCurrency = null,
  termsAccepted,
  onTermsAcceptedChange,
  termsError,
  onTermsError,
  paying = false,
  confirming = false,
  cancelLocked = false,
  resume = false,
  lockedSelection = null,
  initialSelection = null,
  sessionCurrency = null,
  expressCheckout = null,
  stripeForm = null,
  ziinaForm = null,
  stripeCheckout,
  hidePlaceOrder = false,
  hideBack = false,
  wallets: walletsProp,
  onExpressModeChange,
  onPlaceOrder,
  onBack,
  onSelectionChange,
}) => {
  const t = useCustomerT();
  const locale = useCustomerLocale();
  const displayCurrency = usePaymentDisplayCurrency();
  const mobile = useNarrowViewport(MOBILE_CHECKOUT_MEDIA_QUERY);
  const contextWallets = useContext(WalletAvailabilityContext);
  const wallets = walletsProp ?? contextWallets;
  const startsOnZiina = (lockedSelection?.provider ?? initialSelection?.provider) === "ziina";
  const [method, setMethod] = useState<TCheckoutPayMethod>(startsOnZiina ? "ziina" : "card");
  const [linkSuppressed, setLinkSuppressed] = useState(startsOnZiina);
  const methodForRender: TCheckoutPayMethod =
    lockedSelection?.provider === "ziina"
      ? "ziina"
      : method === "apple_pay" && !wallets.applePay
        ? "card"
        : method === "google_pay" && !wallets.googlePay
          ? "card"
          : method;
  const activeProvider: "stripe" | "ziina" = methodForRender === "ziina" ? "ziina" : "stripe";
  const stripeChoice = choices.find((choice) => choice.provider === "stripe") ?? null;
  const ziinaChoice = choices.find((choice) => choice.provider === "ziina") ?? null;
  const selected = activeProvider === "ziina" ? ziinaChoice : stripeChoice;
  const journey = chargeFor(selected, activeProvider, catalogCurrency);
  const activeCurrency =
    lockedSelection?.currency ??
    (activeProvider === "stripe" && sessionCurrency ? sessionCurrency : journey.currency);
  const fellBackToUsd = journey.fellBackToUsd && activeCurrency === "USD";
  const resumeStripe = resume && activeProvider === "stripe" && !stripeForm && methodForRender === "card";
  const onSelectionChangeRef = useRef(onSelectionChange);
  const onExpressModeChangeRef = useRef(onExpressModeChange);
  const displayCurrencyRef = useRef(displayCurrency);
  const publishedSelectionRef = useRef<TPaymentChoiceSelection | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const placeRef = useRef<HTMLDivElement>(null);
  const expressMode: TExpressCheckoutMode =
    methodForRender === "apple_pay" ? "apple_pay" : methodForRender === "google_pay" ? "google_pay" : "link";
  const sticky = useStickyPlaceOrder(mobile, methodForRender, confirming || paying, cardRef, placeRef);

  useEffect(() => {
    onSelectionChangeRef.current = onSelectionChange;
    onExpressModeChangeRef.current = onExpressModeChange;
  }, [onExpressModeChange, onSelectionChange]);

  useLayoutEffect(() => {
    displayCurrencyRef.current = displayCurrency;
  }, [displayCurrency]);

  useEffect(() => {
    onExpressModeChangeRef.current?.(expressMode);
  }, [expressMode]);

  useLayoutEffect(() => {
    if (!selected) return;
    const next = { provider: selected.provider, currency: activeCurrency };
    const published = publishedSelectionRef.current;
    if (!published || published.provider !== next.provider || published.currency !== next.currency) {
      publishedSelectionRef.current = next;
      onSelectionChangeRef.current?.(next);
    }
    const quoted = selected.currencies.find((item) => item.code === activeCurrency)?.amountMinor ?? null;
    const display = displayCurrencyRef.current;
    display?.setCurrency(activeCurrency);
    display?.setTotal(
      quoted
        ? {
            currency: activeCurrency,
            text: formatMinorAmount(quoted, activeCurrency, locale, "code"),
          }
        : null,
    );
  }, [activeCurrency, locale, selected]);

  useEffect(() => {
    if (!mobile) return;
    const card = cardRef.current;
    if (!card) return;
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !card.contains(target)) return;
      const view = window.visualViewport;
      const top = (view?.offsetTop ?? 0) + 8;
      const bottom = (view?.offsetTop ?? 0) + (view?.height ?? window.innerHeight) - STICKY_PLACE_ORDER_PX - 8;
      const rect = target.getBoundingClientRect();
      if (rect.bottom > bottom || rect.top < top) {
        target.scrollIntoView({ block: "center", behavior: prefersReducedScroll() });
      }
    };
    card.addEventListener("focusin", onFocusIn);
    return () => card.removeEventListener("focusin", onFocusIn);
  }, [mobile]);

  const busy = paying || confirming || cancelLocked;
  const walletMethod = methodForRender === "apple_pay" || methodForRender === "google_pay";
  const linkHeld = linkSuppressed || methodForRender === "ziina";
  const expressCollapsed = linkHeld;
  const linkCanCharge = !busy && (!linkHeld || walletMethod);
  const placeOrderHidden =
    hidePlaceOrder || walletMethod || methodForRender === "link" || (methodForRender === "ziina" && Boolean(ziinaForm));
  const showBack = !hideBack;
  const placeOrderDisabled =
    busy ||
    (activeProvider === "stripe" &&
      methodForRender === "card" &&
      !resumeStripe &&
      (stripeCheckout === "loading" || (Boolean(stripeForm) && stripeCheckout !== "ready")));

  const rejectTerms = () => {
    onTermsError(t("checkout.errors.termsRequired"));
    revealCheckoutTerms();
  };

  const selectMethod = (next: TCheckoutPayMethod) => {
    if (confirming || cancelLocked) return;
    if (lockedSelection && (next === "ziina" ? "ziina" : "stripe") !== lockedSelection.provider) return;
    if (next === "ziina" && !ziinaChoice) return;
    if ((next === "card" || next === "link") && !stripeChoice) return;
    if (next === "apple_pay" && !wallets.applePay) return;
    if (next === "google_pay" && !wallets.googlePay) return;
    if (next === "ziina") setLinkSuppressed(true);
    setMethod(next);
  };

  const selectExpress = () => {
    if (confirming || cancelLocked) return;
    if (lockedSelection && lockedSelection.provider !== "stripe") return;
    if (!stripeChoice) return;
    setLinkSuppressed(false);
    setMethod("link");
  };

  const place = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (placeOrderDisabled || placeOrderHidden || !selected) return;
    if (!termsAccepted) {
      rejectTerms();
      return;
    }
    onPlaceOrder({ provider: selected.provider, currency: activeCurrency });
  };

  const blockNativeSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
  };

  const back = () => {
    if (busy) return;
    onBack();
  };

  const amountMinor = selected?.currencies.find((item) => item.code === activeCurrency)?.amountMinor ?? null;
  const amountText = amountMinor
    ? formatMinorAmount(amountMinor, activeCurrency, locale, "code")
    : activeCurrency;
  const payingLine = t("payment.payingIn", {
    currency: payingCurrencyName(activeCurrency, locale),
    amount: amountText,
  });
  const expressChrome = Boolean(stripeChoice && expressCheckout);

  return (
    <section
      ref={cardRef}
      className="border-border bg-card w-full min-w-0 space-y-3 rounded-[12px] border p-4 shadow-[0_8px_32px_rgba(1,32,49,0.06)] max-[380px]:px-2.5 max-[360px]:p-2.5 sm:space-y-4 sm:p-6"
      aria-labelledby="payment-details-title"
      data-testid="payment-provider-choice"
    >
      <div className="space-y-1">
        <h2
          id="payment-details-title"
          tabIndex={-1}
          className="font-heading text-base! font-semibold outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 md:text-lg!"
        >
          {t("payment.detailsTitle")}
        </h2>
        <p className="text-muted-foreground text-sm" data-testid="payment-paying-in">
          <bdi>{payingLine}</bdi>
        </p>
        {fellBackToUsd ? (
          <p className="text-muted-foreground text-sm" data-testid="payment-currency-fallback">
            {t("payment.chargesInUsd")}
          </p>
        ) : null}
      </div>

      <ExpressChargeGate canCharge={linkCanCharge}>
        {expressChrome ? (
          <div
            className={cn(
              "min-w-0 rounded-[12px] border p-3",
              methodForRender === "link" ? "border-primary border-2" : "border-border",
            )}
            data-testid="payment-express-box"
            data-collapsed={expressCollapsed ? "true" : "false"}
          >
            <h3 className="text-muted-foreground text-center text-sm! font-medium">
              <button
                type="button"
                className="inline-flex items-center justify-center gap-1.5"
                aria-expanded={!expressCollapsed}
                aria-pressed={methodForRender === "link"}
                onClick={selectExpress}
              >
                {t("payment.expressCheckout")}
                <svg
                  viewBox="0 0 16 16"
                  className={cn(
                    "size-3.5 shrink-0 transition-transform duration-200 motion-reduce:transition-none",
                    expressCollapsed ? "-rotate-90" : "rotate-0",
                  )}
                  aria-hidden
                >
                  <path d="M4 6.2 8 10.2 12 6.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </button>
            </h3>
            <div
              className={cn(
                "grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
                expressCollapsed ? "grid-rows-[0fr]" : "grid-rows-[1fr]",
              )}
            >
              <div className="min-h-0 overflow-hidden">
                <div
                  className={cn("pt-2", expressCollapsed && "invisible")}
                  inert={expressCollapsed || undefined}
                  aria-hidden={expressCollapsed || undefined}
                >
                  {walletMethod ? (
                    <LinkPayButton onClick={selectExpress} />
                  ) : (
                    <div
                      data-testid="payment-express-checkout"
                      data-link-can-charge={linkCanCharge ? "true" : "false"}
                      className={cn("min-h-11", !linkCanCharge && "pointer-events-none")}
                    >
                      {expressCheckout}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {expressChrome ? (
          <div className="flex items-center gap-3" data-testid="payment-express-or" aria-hidden="true">
            <span className="bg-border h-px flex-1" />
            <span className="text-muted-foreground text-xs font-semibold tracking-wide">{t("payment.expressOr")}</span>
            <span className="bg-border h-px flex-1" />
          </div>
        ) : null}

        <div role="radiogroup" aria-label={t("payment.detailsTitle")} className="space-y-2">
          {stripeChoice ? (
            <MethodRow
              id="card"
              testId="payment-choice-stripe"
              label={t("payment.stripeOption")}
              accessibleName={`${t("payment.stripeOption")}, American Express, Discover, Visa, Mastercard`}
              selected={methodForRender === "card"}
              onSelect={() => selectMethod("card")}
              marks={<CardNetworkMarks />}
            >
              {methodForRender === "card" ? (
                <div className="space-y-3">
                  {stripeForm ?? <p className="text-muted-foreground text-sm">{t("payment.stripeFormPending")}</p>}
                  {resumeStripe ? <p className="text-muted-foreground text-sm">{t("payment.resumeHint")}</p> : null}
                </div>
              ) : null}
            </MethodRow>
          ) : null}

          {ziinaChoice ? (
            <MethodRow
              id="ziina"
              testId="payment-choice-ziina"
              label={t("payment.ziinaOption")}
              accessibleName={t("payment.ziinaOption")}
              selected={methodForRender === "ziina"}
              onSelect={() => selectMethod("ziina")}
              marks={<ZiinaMark label={t("payment.ziinaOption")} />}
            >
              {methodForRender === "ziina" ? (
                <div className="space-y-3">
                  {ziinaForm ?? <p className="text-muted-foreground text-sm">{t("payment.ziinaFormPending")}</p>}
                </div>
              ) : null}
            </MethodRow>
          ) : null}

          {stripeChoice && wallets.applePay ? (
            <MethodRow
              id="apple-pay"
              testId="payment-choice-apple-pay"
              label={t("payment.applePayOption")}
              accessibleName={t("payment.applePayOption")}
              selected={methodForRender === "apple_pay"}
              onSelect={() => selectMethod("apple_pay")}
              marks={<ApplePayMark label={t("payment.applePayOption")} />}
            >
              {methodForRender === "apple_pay" && expressCheckout ? (
                <div data-testid="payment-express-checkout" data-link-can-charge={linkCanCharge ? "true" : "false"}>
                  {expressCheckout}
                </div>
              ) : null}
            </MethodRow>
          ) : null}

          {stripeChoice && wallets.googlePay ? (
            <MethodRow
              id="google-pay"
              testId="payment-choice-google-pay"
              label={t("payment.googlePayOption")}
              accessibleName={t("payment.googlePayOption")}
              selected={methodForRender === "google_pay"}
              onSelect={() => selectMethod("google_pay")}
              marks={<GooglePayMark label={t("payment.googlePayOption")} />}
            >
              {methodForRender === "google_pay" && expressCheckout ? (
                <div data-testid="payment-express-checkout" data-link-can-charge={linkCanCharge ? "true" : "false"}>
                  {expressCheckout}
                </div>
              ) : null}
            </MethodRow>
          ) : null}
        </div>
      </ExpressChargeGate>

      <CheckoutTermsCheckbox
        checked={termsAccepted}
        onCheckedChange={(next) => {
          onTermsAcceptedChange(next);
          onTermsError(next ? null : t("checkout.errors.termsRequired"));
        }}
        error={termsError}
      />

      {showBack || !placeOrderHidden ? (
        <form className="flex flex-col gap-3" onSubmit={blockNativeSubmit}>
          {showBack ? (
            <ClientButton
              type="button"
              brand="white"
              variant="outline"
              className="h-12 w-full min-w-0"
              disabled={busy}
              onClick={back}
            >
              {t("payment.back")}
            </ClientButton>
          ) : null}
          {placeOrderHidden ? null : (
            <div ref={placeRef} data-testid="payment-place-order">
              <ClientButton
                type="button"
                brand="cta"
                className="h-[52px] w-full min-w-0"
                disabled={placeOrderDisabled}
                onClick={place}
              >
                {resumeStripe ? t("payment.continuePayment") : t("payment.placeOrder")}
              </ClientButton>
            </div>
          )}
        </form>
      ) : null}
      <p className="text-muted-foreground text-center text-xs">
        {activeProvider === "ziina" ? t("payment.secureZiinaLine") : t("payment.secureCardLine")}
      </p>
      {sticky.visible && !placeOrderHidden ? (
        <>
          <div aria-hidden style={{ height: `calc(${STICKY_PLACE_ORDER_PX}px + env(safe-area-inset-bottom, 0px))` }} />
          <div
            data-testid="payment-sticky-place-order"
            className="border-border bg-card fixed inset-x-0 z-40 border-t px-3 pt-2 shadow-[0_-4px_16px_rgba(1,32,49,0.06)]"
            style={{
              bottom: sticky.keyboardOffset,
              paddingBottom: "max(10px, env(safe-area-inset-bottom))",
            }}
          >
            <div className="mx-auto flex w-full max-w-4xl items-center gap-3">
              <div className="min-w-0">
                <p className="text-foreground text-xs font-semibold">
                  {methodForRender === "ziina" ? t("payment.stickyTotalZiina") : t("payment.stickyTotalCard")}
                </p>
                <p className="text-foreground text-sm font-bold tabular-nums">
                  <bdi>{amountText}</bdi>
                </p>
              </div>
              <ClientButton
                type="button"
                brand="cta"
                className="ms-auto h-12 min-w-[9.5rem] flex-1"
                disabled={placeOrderDisabled}
                onClick={place}
              >
                {resumeStripe ? t("payment.continuePayment") : t("payment.placeOrder")}
              </ClientButton>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
};

interface ILinkPayButtonProps {
  onClick: () => void;
}

/** Switches back to Express Checkout while the one Stripe element is on a wallet row. It does not charge. */
const LinkPayButton: FC<ILinkPayButtonProps> = ({ onClick }) => {
  const t = useCustomerT();
  return (
    <button
      type="button"
      data-testid="payment-express-link"
      className="flex h-11 w-full items-center justify-center rounded-[6px] bg-[#00D66F] text-[15px] font-semibold text-[#011E0F]"
      onClick={onClick}
    >
      {t("payment.useLink")}
    </button>
  );
};

const prefersReducedScroll = (): ScrollBehavior =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";

interface IMethodRowProps {
  id: string;
  testId: string;
  label: string;
  accessibleName: string;
  selected: boolean;
  onSelect: () => void;
  marks: ReactNode;
  children?: ReactNode;
}

const MethodRow: FC<IMethodRowProps> = ({ id, testId, label, accessibleName, selected, onSelect, marks, children }) => (
  <div
    className={cn("bg-white min-w-0 rounded-[12px]", selected ? "border-primary border-2" : "border-border border")}
    data-testid={testId}
  >
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={accessibleName}
      className="flex min-h-[54px] w-full min-w-0 flex-wrap items-center gap-x-1 gap-y-1 px-1 py-2 text-start min-[361px]:gap-x-1.5 min-[361px]:px-1.5 min-[401px]:gap-x-3 min-[401px]:px-3"
      onClick={onSelect}
    >
      <span
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded-full border",
          selected ? "border-[#224d64]" : "border-border",
        )}
        aria-hidden
      >
        {selected ? <span className="size-2 rounded-full bg-[#224d64]" /> : null}
      </span>
      <span id={`payment-method-${id}`} className="whitespace-nowrap text-sm font-semibold">
        {label}
      </span>
      <span className="ms-auto flex min-w-0 max-w-full shrink-0 justify-end">
        {marks}
      </span>
    </button>
    {selected && children ? <div className="border-border space-y-3 border-t px-3 py-3">{children}</div> : null}
  </div>
);
