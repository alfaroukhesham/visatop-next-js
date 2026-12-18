import type { TFincraHostedCheckoutData, TFincraInlineCheckoutData } from "@/lib/payments/fincra-inline";

export type CheckoutSessionData =
  | { provider: "paddle"; transactionId: string; clientToken: string }
  | { provider: "ziina"; embeddedUrl: string }
  | { provider: "stripe"; clientSecret: string; publishableKey: string }
  | { provider: "stripe"; status: "complete" }
  | TFincraInlineCheckoutData
  | TFincraHostedCheckoutData
  | { provider: "fincra"; mode: "paid" };

export type TZiinaCheckoutSession =
  | { kind: "open"; embeddedUrl: string; currency?: string }
  | { kind: "none" }
  | { kind: "paid" }
  | { kind: "confirming" }
  | { kind: "closed"; status: string }
  | { kind: "unavailable" }
  | { kind: "not_ziina" };

export type TResumeCheckoutSession =
  | TZiinaCheckoutSession
  | { kind: "fincra_redirect"; redirectUrl: string }
  | { kind: "fincra_inline"; checkout: TFincraInlineCheckoutData }
  | { kind: "stripe_summary"; provider: "stripe"; currency: string };
