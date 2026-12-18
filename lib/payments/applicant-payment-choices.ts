import { getLocalCheckoutByNationality } from "@/lib/payments/local-checkout-config";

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

const prefer = (currencies: readonly string[], preferred: string): string =>
  currencies.includes(preferred) ? preferred : currencies[0] ?? "";

/**
 * Payment options an applicant may choose.
 * Nigeria and South Africa: Stripe in the stored local currency (default), Ziina in USD/AED.
 * Every other country: Stripe default and Ziina secondary, both in the visible USD/AED prices.
 * Fincra is never offered for a new checkout.
 */
export const listApplicantPaymentChoices = (input: {
  nationalityCode: string;
  visibleCurrencies: readonly { code: string; kind: "global" | "local" }[];
  hasStoredLocalPrice: boolean;
  preferredCurrency?: string | null;
}): TApplicantPaymentChoice[] => {
  const preferred = norm(input.preferredCurrency);
  const globals = visibleGlobals(input.visibleCurrencies);
  const local = getLocalCheckoutByNationality(input.nationalityCode);
  const localCode = local ? norm(local.currency) : "";
  const localVisible = input.visibleCurrencies.some(
    (c) => norm(c.code) === localCode && c.kind === "local",
  );
  const offerLocalStripe = Boolean(localCode && localVisible && input.hasStoredLocalPrice);

  const choices: TApplicantPaymentChoice[] = [];
  if (offerLocalStripe) {
    choices.push({
      provider: "stripe",
      currencies: [localCode],
      defaultCurrency: localCode,
      isDefault: true,
    });
  } else if (globals.length > 0) {
    choices.push({
      provider: "stripe",
      currencies: [...globals],
      defaultCurrency: prefer(globals, preferred),
      isDefault: true,
    });
  }

  if (globals.length > 0) {
    const ziinaPreferred = offerLocalStripe && (preferred === "USD" || preferred === "AED") ? preferred : preferred;
    choices.push({
      provider: "ziina",
      currencies: [...globals],
      defaultCurrency: prefer(globals, offerLocalStripe ? ziinaPreferred : preferred),
      isDefault: false,
    });
  }

  return choices;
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
