import type { StripeElementLocale } from "@stripe/stripe-js";

/** Page slugs this Stripe.js build can render. Hausa and Hindi stay English. */
const PAGE_LOCALE_TO_STRIPE: Record<string, StripeElementLocale> = {
  ar: "ar",
  de: "de",
  en: "en",
  es: "es",
  fr: "fr",
  it: "it",
  ru: "ru",
  tl: "fil",
  tr: "tr",
};

export const stripeElementLocale = (pageLocale: string): StripeElementLocale =>
  PAGE_LOCALE_TO_STRIPE[pageLocale.trim().toLowerCase()] ?? "en";
