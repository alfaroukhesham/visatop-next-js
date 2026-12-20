"use client";

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FC,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { ClientButton } from "@/components/client/client-button";
import { useCustomerLocale, useCustomerT } from "@/components/client/customer-i18n-provider";
import { CheckoutTermsCheckbox } from "@/components/apply/checkout-terms-checkbox";
import { usePaymentDisplayCurrency } from "@/components/apply/payment-display-currency";
import type { TPublicPaymentChoice } from "@/lib/applications/public-application";
import { formatMinorAmount } from "@/lib/apply/checkout-extras-ui";
import { formatLocalCheckoutCurrencyName } from "@/lib/payments/local-checkout-config";
import { cn } from "@/lib/utils";

export type TPaymentChoiceSelection = {
  provider: "stripe" | "ziina";
  currency: string;
};

interface IPaymentProviderChoiceProps {
  choices: TPublicPaymentChoice[];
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
   * Currency of the open Stripe Checkout Session. Other Stripe currencies stay disabled.
   * The provider radios stay usable so Ziina can still be chosen.
   */
  sessionCurrency?: string | null;
  /** Stripe Express Checkout (Link, and wallets the browser can use). */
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
  onPlaceOrder: (selection: TPaymentChoiceSelection) => void;
  onBack: () => void;
  onSelectionChange?: (selection: TPaymentChoiceSelection) => void;
}

const STRIPE_MARKS = ["Visa", "Mastercard", "Apple Pay", "Google Pay"] as const;

/** Link confirms the open Stripe session. False while that session is not the total on screen, or while cancel is in flight. */
const ExpressChargeGateContext = createContext(true);

export const useExpressChargeAllowed = (): boolean => useContext(ExpressChargeGateContext);

const ExpressChargeGate: FC<{ canCharge: boolean; children: ReactNode }> = ({ canCharge, children }) => (
  <ExpressChargeGateContext.Provider value={canCharge}>{children}</ExpressChargeGateContext.Provider>
);

const BrandMarks: FC<{ provider: "stripe" | "ziina" }> = ({ provider }) => {
  const marks = provider === "stripe" ? STRIPE_MARKS : ["Ziina"];
  return (
    <span className="flex max-w-full flex-wrap justify-end gap-1">
      {marks.map((mark) => (
        <span
          key={mark}
          className="border-border text-foreground inline-flex h-6 items-center rounded border bg-white px-1.5 text-[10px] font-semibold leading-none"
        >
          {mark}
        </span>
      ))}
    </span>
  );
};

export const PaymentProviderChoice: FC<IPaymentProviderChoiceProps> = ({
  choices,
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
  onPlaceOrder,
  onBack,
  onSelectionChange,
}) => {
  const t = useCustomerT();
  const locale = useCustomerLocale();
  const displayCurrency = usePaymentDisplayCurrency();
  const initial = choices.find((choice) => choice.isDefault) ?? choices[0];
  const [provider, setProvider] = useState<"stripe" | "ziina">(
    lockedSelection?.provider ?? initialSelection?.provider ?? initial?.provider ?? "stripe",
  );
  const [currency, setCurrency] = useState(
    lockedSelection?.currency ?? initialSelection?.currency ?? initial?.defaultCurrency ?? "USD",
  );
  const activeProvider = lockedSelection?.provider ?? provider;
  const activeCurrency =
    lockedSelection?.currency ??
    (activeProvider === "stripe" && sessionCurrency ? sessionCurrency : currency);
  const resumeStripe = resume && activeProvider === "stripe" && !stripeForm;
  const onSelectionChangeRef = useRef(onSelectionChange);
  const displayCurrencyRef = useRef(displayCurrency);
  const publishedSelectionRef = useRef<TPaymentChoiceSelection | null>(null);

  useEffect(() => {
    onSelectionChangeRef.current = onSelectionChange;
  }, [onSelectionChange]);

  useLayoutEffect(() => {
    displayCurrencyRef.current = displayCurrency;
  }, [displayCurrency]);

  useLayoutEffect(() => {
    const next = { provider: activeProvider, currency: activeCurrency };
    const published = publishedSelectionRef.current;
    if (!published || published.provider !== next.provider || published.currency !== next.currency) {
      publishedSelectionRef.current = next;
      onSelectionChangeRef.current?.(next);
    }
    const quoted =
      choices
        .find((item) => item.provider === activeProvider)
        ?.currencies.find((item) => item.code === activeCurrency)?.amountMinor ?? null;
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
  }, [activeProvider, activeCurrency, choices, locale]);

  const stripeChoice = choices.find((choice) => choice.provider === "stripe") ?? null;
  const selected = choices.find((choice) => choice.provider === activeProvider) ?? initial;
  const busy = paying || confirming || cancelLocked;
  const linkCanCharge =
    activeProvider === "stripe" &&
    (!sessionCurrency || activeCurrency === sessionCurrency) &&
    !busy;

  const selectProvider = (next: "stripe" | "ziina") => {
    if (confirming || cancelLocked) return;
    if (lockedSelection && next !== lockedSelection.provider) return;
    const choice = choices.find((item) => item.provider === next);
    if (!choice) return;
    setProvider(next);
    const nextCurrency = next === "stripe" && sessionCurrency ? sessionCurrency : activeCurrency;
    if (!choice.currencies.some((item) => item.code === nextCurrency)) {
      setCurrency(choice.defaultCurrency);
    }
  };

  const placeOrderHidden = hidePlaceOrder || (activeProvider === "ziina" && Boolean(ziinaForm));
  const showBack = !hideBack;
  const showPlace = !placeOrderHidden;
  const placeOrderDisabled =
    busy ||
    (activeProvider === "stripe" &&
      !resumeStripe &&
      (stripeCheckout === "loading" || (Boolean(stripeForm) && stripeCheckout !== "ready")));

  const place = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (placeOrderDisabled || placeOrderHidden || !selected) return;
    if (!termsAccepted) {
      onTermsError(t("checkout.errors.termsRequired"));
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

  return (
    <section
      className="border-border bg-card w-full min-w-0 space-y-4 rounded-[12px] border p-4 shadow-[0_8px_32px_rgba(1,32,49,0.06)] sm:p-6"
      aria-labelledby="payment-details-title"
      data-testid="payment-provider-choice"
    >
      <div className="space-y-1">
        <h2 id="payment-details-title" tabIndex={-1} className="font-heading text-base! font-semibold md:text-lg!">
          {t("payment.detailsTitle")}
        </h2>
        <p className="text-muted-foreground text-sm leading-relaxed">{t("payment.choiceIntro")}</p>
      </div>

      {stripeChoice && expressCheckout ? (
        <ExpressChargeGate canCharge={linkCanCharge}>
          <div
            className="min-w-0 space-y-2"
            data-testid="payment-express-checkout"
            data-link-can-charge={linkCanCharge ? "true" : "false"}
          >
            <h3 className="text-foreground text-sm! font-semibold">{t("payment.expressCheckout")}</h3>
            <div
              className={cn(!linkCanCharge && "pointer-events-none opacity-60")}
              inert={!linkCanCharge}
              aria-disabled={!linkCanCharge}
            >
              {expressCheckout}
            </div>
          </div>
        </ExpressChargeGate>
      ) : null}

      {stripeChoice && expressCheckout ? (
        <div className="flex items-center gap-3" aria-hidden="true">
          <span className="bg-border h-px flex-1" />
          <span className="text-muted-foreground text-xs font-semibold tracking-wide">{t("payment.expressOr")}</span>
          <span className="bg-border h-px flex-1" />
        </div>
      ) : null}

      <div role="radiogroup" aria-label={t("payment.detailsTitle")} className="space-y-3">
        {choices.map((choice) => {
          const isSelected = choice.provider === selected?.provider;
          const label = choice.provider === "stripe" ? t("payment.stripeOption") : t("payment.ziinaOption");
          const methods = choice.provider === "stripe" ? t("payment.stripeMethods") : t("payment.ziinaMethods");
          const form = choice.provider === "stripe" ? stripeForm : ziinaForm;
          const pending =
            choice.provider === "stripe" ? t("payment.stripeFormPending") : t("payment.ziinaFormPending");
          return (
            <div
              key={choice.provider}
              className={cn(
                "bg-white min-w-0 rounded-[12px]",
                isSelected ? "border-primary border-2" : "border-border border",
              )}
              data-testid={`payment-choice-${choice.provider}`}
            >
              <button
                type="button"
                role="radio"
                aria-checked={isSelected}
                className="flex w-full min-w-0 flex-col gap-2 p-3 text-start sm:flex-row sm:items-center sm:gap-3 sm:p-4"
                onClick={() => selectProvider(choice.provider)}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn(
                      "flex size-4 shrink-0 items-center justify-center rounded-full border",
                      isSelected ? "border-primary" : "border-border",
                    )}
                    aria-hidden
                  >
                    {isSelected ? <span className="bg-primary size-2 rounded-full" /> : null}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">
                      {label}
                      <span className="text-muted-foreground font-normal">
                        {" · "}
                        {choice.currencies.map((item) => item.code).join(" / ")}
                      </span>
                    </span>
                    {choice.isDefault ? (
                      <span className="text-secondary text-xs font-medium">{t("payment.recommended")}</span>
                    ) : null}
                  </span>
                </span>
                <span className="sm:ms-auto">
                  <BrandMarks provider={choice.provider} />
                </span>
              </button>
              {isSelected ? (
                <div className="border-border space-y-3 border-t px-3 py-3 sm:px-4">
                  <p className="text-muted-foreground text-sm">{methods}</p>
                  <fieldset className="space-y-2">
                    <legend className="text-foreground text-sm font-medium">{t("payment.currenciesLabel")}</legend>
                    {choice.currencies.map((item) => {
                      const name = formatLocalCheckoutCurrencyName(item.code, locale) || item.code;
                      const amount =
                        item.amountMinor !== null
                          ? formatMinorAmount(item.amountMinor, item.code, locale, "code")
                          : null;
                      return (
                        <label key={item.code} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                          <input
                            type="radio"
                            name={`payment-currency-${choice.provider}`}
                            className="accent-primary size-4"
                            checked={activeCurrency === item.code}
                            disabled={
                              confirming ||
                              cancelLocked ||
                              (Boolean(lockedSelection) && item.code !== lockedSelection?.currency) ||
                              (choice.provider === "stripe" &&
                                Boolean(sessionCurrency) &&
                                item.code !== sessionCurrency)
                            }
                            onChange={() => {
                              if (confirming || cancelLocked) return;
                              if (lockedSelection && item.code !== lockedSelection.currency) return;
                              if (
                                choice.provider === "stripe" &&
                                sessionCurrency &&
                                item.code !== sessionCurrency
                              ) {
                                return;
                              }
                              setCurrency(item.code);
                            }}
                          />
                          <span>
                            {t("payment.payInCurrency", { currency: name })}
                            {amount ? <span className="text-muted-foreground"> · {amount}</span> : null}
                          </span>
                        </label>
                      );
                    })}
                  </fieldset>
                  {form ?? <p className="text-muted-foreground text-sm">{pending}</p>}
                  {resumeStripe && !form ? (
                    <p className="text-muted-foreground text-sm">{t("payment.resumeHint")}</p>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <CheckoutTermsCheckbox
        checked={termsAccepted}
        onCheckedChange={(next) => {
          onTermsAcceptedChange(next);
          onTermsError(next ? null : t("checkout.errors.termsRequired"));
        }}
        error={termsError}
      />

      {showBack || showPlace ? (
        <form className="flex flex-col gap-3" onSubmit={blockNativeSubmit}>
          {showBack ? (
            <ClientButton
              type="button"
              brand="white"
              variant="outline"
              className="w-full min-w-0"
              disabled={busy}
              onClick={back}
            >
              {t("payment.back")}
            </ClientButton>
          ) : null}
          {showPlace ? (
            <ClientButton
              type="button"
              brand="cta"
              className="w-full min-w-0"
              disabled={placeOrderDisabled}
              onClick={place}
            >
              {resumeStripe ? t("payment.continuePayment") : t("payment.placeOrder")}
            </ClientButton>
          ) : null}
        </form>
      ) : null}
      <p className="text-muted-foreground text-center text-xs">
        {activeProvider === "ziina" ? t("payment.secureZiinaLine") : t("payment.secureCardLine")}
      </p>
    </section>
  );
};
