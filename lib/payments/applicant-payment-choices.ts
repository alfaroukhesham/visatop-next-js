import { getLocalCheckoutByNationality } from "@/lib/payments/local-checkout-config";
import { resolveJourneyChargeCurrency } from "@/lib/payments/journey-charge-currency";

export type TPaymentChoiceProvider = "stripe" | "ziina";

/** Global catalog currencies Ziina can charge. Stripe uses these outside NG/ZA local checkout. */
export const GLOBAL_PAYMENT_CURRENCIES = ["USD", "AED"] as const;

export type TApplicantPaymentChoice = {
  provider: TPaymentChoiceProvider;
  /** Currencies this provider may charge for this applicant. Server-enforced. */
  currencies: string[];
  defaultCurrency: string;
  isDefault: boolean;
};

export type TPaymentChoiceFailure = "provider_not_allowed" | "currency_not_allowed" | "no_choices";

const norm = (value: string | null | undefined): string => (value ?? "").trim().toUpperCase();

const visibleGlobals = (
  visibleCurrencies: readonly { code: string; kind: "global" | "local" }[],
): string[] => {
  const visible = new Set(visibleCurrencies.map((c) => norm(c.code)));
  return GLOBAL_PAYMENT_CURRENCIES.filter((code) => visible.has(code));
};

/**
 * One currency per provider. The currency is the one chosen at the start of the journey.
 * Stripe charges that currency when it can, including NGN or ZAR when a stored price exists.
 * It does not force the local currency when the journey started in another currency.
 * Ziina charges USD unless the journey currency is AED.
 * Fincra is never offered for a new checkout.
 */
export const listApplicantPaymentChoices = (input: {
  nationalityCode: string;
  visibleCurrencies: readonly { code: string; kind: "global" | "local" }[];
  hasStoredLocalPrice: boolean;
  preferredCurrency?: string | null;
}): TApplicantPaymentChoice[] => {
  const catalogCurrency = norm(input.preferredCurrency) || "USD";
  const globals = visibleGlobals(input.visibleCurrencies);
  const local = getLocalCheckoutByNationality(input.nationalityCode);
  const localCode = local ? norm(local.currency) : "";
  const localVisible = input.visibleCurrencies.some(
    (c) => norm(c.code) === localCode && c.kind === "local",
  );
  const stripeChargeable = [...globals];
  if (localCode && localVisible && input.hasStoredLocalPrice && !stripeChargeable.includes(localCode)) {
    stripeChargeable.push(localCode);
  }

  const choices: TApplicantPaymentChoice[] = [];
  if (stripeChargeable.length > 0) {
    const stripe = resolveJourneyChargeCurrency({
      provider: "stripe",
      catalogCurrency,
      chargeableCurrencies: stripeChargeable,
    });
    choices.push({
      provider: "stripe",
      currencies: [stripe.currency],
      defaultCurrency: stripe.currency,
      isDefault: true,
    });
  }

  if (globals.length > 0) {
    const ziina = resolveJourneyChargeCurrency({
      provider: "ziina",
      catalogCurrency,
      chargeableCurrencies: globals,
    });
    choices.push({
      provider: "ziina",
      currencies: [ziina.currency],
      defaultCurrency: ziina.currency,
      isDefault: choices.length === 0,
    });
  }

  return choices;
};

/**
 * Currency the server charges for Stripe or Ziina.
 * Ignores a client-sent currency. Returns null for Fincra so that path is unchanged.
 */
export const currencyForJourneyCheckout = (
  choices: readonly TApplicantPaymentChoice[],
  requestedProvider: string | null | undefined,
): string | null => {
  const normalized = norm(requestedProvider).toLowerCase();
  if (normalized === "fincra") return null;
  const matched =
    choices.find((choice) => choice.provider === normalized) ??
    choices.find((choice) => choice.isDefault) ??
    choices[0];
  if (!matched || (matched.provider !== "stripe" && matched.provider !== "ziina")) return null;
  return matched.defaultCurrency;
};

export const selectApplicantPaymentChoice = (
  choices: readonly TApplicantPaymentChoice[],
  requested: { provider?: string | null; currency?: string | null },
):
  | { ok: true; provider: TPaymentChoiceProvider; currency: string; isDefault: boolean }
  | { ok: false; reason: TPaymentChoiceFailure } => {
  if (choices.length === 0) return { ok: false, reason: "no_choices" };
  const requestedProvider = norm(requested.provider).toLowerCase();
  const choice = requestedProvider
    ? choices.find((c) => c.provider === requestedProvider)
    : choices.find((c) => c.isDefault) ?? choices[0];
  if (!choice || (requestedProvider && choice.provider !== requestedProvider)) {
    return { ok: false, reason: "provider_not_allowed" };
  }
  const requestedCurrency = norm(requested.currency);
  const currency = requestedCurrency || choice.defaultCurrency;
  if (!choice.currencies.includes(currency)) {
    return { ok: false, reason: "currency_not_allowed" };
  }
  return { ok: true, provider: choice.provider, currency, isDefault: choice.isDefault };
};
