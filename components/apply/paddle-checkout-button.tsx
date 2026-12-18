"use client";

import { useState } from "react";
import { flushSync } from "react-dom";
import {
  CheckoutEventNames,
  CheckoutEventsStatus,
  initializePaddle,
  type PaddleEventData,
} from "@paddle/paddle-js";
import { ClientButton } from "@/components/client/client-button";
import { APPLY_PRIMARY_CTA_CLASS } from "@/components/apply/apply-primary-cta";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import { Loader2 } from "lucide-react";
import { apiHref } from "@/lib/app-href";
import { APPLY_FUNNEL_EVENTS } from "@/lib/analytics/apply-funnel";
import { checkoutRecapTotalFor } from "@/lib/analytics/checkout-recap-total";
import { trackApplyPaymentCompleted, trackEventOnce } from "@/lib/analytics/gtag-client";
import { checkoutErrorToUserMessage } from "@/lib/payments/checkout-client-messages";
import { resolveFincraCheckoutMode } from "@/lib/payments/in-app-browser";
import type { TFincraInlineCheckoutData } from "@/lib/payments/fincra-inline";

interface IPaddleCheckoutButtonProps {
  applicationId: string;
  disabled?: boolean;
  /** Must be true to POST /api/checkout. Unticked clicks must not start payment. */
  termsAccepted?: boolean;
  /** Called when the user tries to pay without accepting Terms (inline error). */
  onTermsRejected?: () => void;
  /** Points at the "Updating total" status while a quote save is in flight. */
  describedBy?: string | null;
  /** Called synchronously before the checkout request, and again if that request fails. */
  onPayingChange?: (paying: boolean) => void;
  /** Checkout was created. The pay step refreshes the quote so extras stay locked. */
  onCheckoutStarted?: () => void;
  onSuccess?: () => void;
  /** Called with Ziina `embedded_url` so checkout stays on the payment step. */
  onZiinaEmbedded?: (embeddedUrl: string) => void;
  onFincraInline?: (checkout: TFincraInlineCheckoutData) => void;
  onFincraRedirect?: (redirectUrl: string) => void;
  /** Server-chosen provider and currency. Omitted uses the applicant's default choice. */
  paymentProvider?: "stripe" | "ziina";
  paymentCurrency?: string;
  onStripeSession?: (session: { clientSecret: string; publishableKey: string }) => void;
  /** Runs whenever the Paddle overlay closes (success, cancel, or dismiss). Use to refetch server payment state. */
  onOverlayClosed?: () => void;
  onCancel?: () => void;
  onError?: (error: string) => void;
}

export function PaddleCheckoutButton({
  applicationId,
  disabled,
  describedBy = null,
  onPayingChange,
  onCheckoutStarted,
  termsAccepted = false,
  onTermsRejected,
  onSuccess,
  onZiinaEmbedded,
  onFincraInline,
  onFincraRedirect,
  paymentProvider,
  paymentCurrency,
  onStripeSession,
  onOverlayClosed,
  onCancel,
  onError,
}: IPaddleCheckoutButtonProps) {
  const t = useCustomerT();
  const [isInitializing, setIsInitializing] = useState(false);

  const handleCheckout = async () => {
    /** Per click: overlay may emit `checkout.updated` (status) without `checkout.completed`. */
    const paymentFinished = { current: false };

    const markSuccess = () => {
      if (paymentFinished.current) return;
      paymentFinished.current = true;
      setIsInitializing(false);
      trackApplyPaymentCompleted({
        applicationId,
        paymentProvider: "paddle",
      });
      onSuccess?.();
    };

    const markFailure = (message: string) => {
      if (paymentFinished.current) return;
      paymentFinished.current = true;
      setIsInitializing(false);
      onPayingChange?.(false);
      onError?.(message);
    };

    if (!termsAccepted) {
      if (onTermsRejected) onTermsRejected();
      else onError?.(t("checkout.errors.termsRequired"));
      return;
    }

    flushSync(() => onPayingChange?.(true));
    setIsInitializing(true);
    try {
      const fincraMode = resolveFincraCheckoutMode({
        requestedMode: undefined,
        userAgent: typeof navigator === "undefined" ? null : navigator.userAgent,
      });
      const res = await fetch(apiHref("/checkout"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId,
          termsAccepted: true,
          ...(paymentProvider ? { paymentProvider } : {}),
          ...(paymentCurrency ? { paymentCurrency } : {}),
          ...(fincraMode === "hosted" ? { fincraMode: "hosted" as const } : {}),
        }),
      });

      const raw = await res.text();
      let envelope: {
        ok?: boolean;
        data?:
          | { provider: "paddle"; transactionId: string; clientToken: string }
          | { provider: "ziina"; embeddedUrl: string }
          | { provider: "stripe"; clientSecret: string; publishableKey: string }
          | { provider: "stripe"; status: "complete" }
          | TFincraInlineCheckoutData
          | { provider: "fincra"; mode?: "hosted" | "inline"; redirectUrl?: string; key?: string }
          | { transactionId?: string; clientToken?: string };
        error?: { code?: string; message?: string; details?: { reason?: string } };
      };
      try {
        envelope = raw ? (JSON.parse(raw) as typeof envelope) : {};
      } catch {
        throw new Error(
          raw.trim().startsWith("<")
            ? `Checkout failed (HTTP ${res.status}: server returned HTML, not JSON). Check the terminal for a route error.`
            : `Checkout failed (HTTP ${res.status}: response was not JSON).`,
        );
      }

      if (!res.ok) {
        throw new Error(checkoutErrorToUserMessage(envelope.error, t));
      }
      onCheckoutStarted?.();

      if (!envelope.ok || !envelope.data) {
        throw new Error(checkoutErrorToUserMessage(envelope.error, t));
      }

      const data = envelope.data;
      const recap = checkoutRecapTotalFor(applicationId);
      const liveCheckoutParams = (input: {
        provider: "ziina" | "fincra";
        value?: number;
        currency?: string;
      }) => {
        const value = input.value ?? recap?.value;
        const currency = input.currency ?? recap?.currency;
        return {
          application_id: applicationId,
          payment_provider: input.provider,
          ...(recap?.nationality ? { nationality: recap.nationality } : {}),
          ...(recap?.serviceId ? { service_id: recap.serviceId } : {}),
          ...(typeof value === "number" && Number.isFinite(value) ? { value } : {}),
          ...(currency ? { currency } : {}),
        };
      };
      if ("provider" in data && data.provider === "stripe") {
        trackEventOnce(
          APPLY_FUNNEL_EVENTS.paymentStarted,
          {
            application_id: applicationId,
            payment_provider: "stripe",
            ...(paymentCurrency ? { currency: paymentCurrency } : {}),
          },
          `${APPLY_FUNNEL_EVENTS.paymentStarted}:${applicationId}:stripe`,
        );
        if ("status" in data && data.status === "complete") {
          onSuccess?.();
          setIsInitializing(false);
          onPayingChange?.(false);
          return;
        }
        if ("clientSecret" in data && data.clientSecret && "publishableKey" in data && data.publishableKey) {
          onStripeSession?.({ clientSecret: data.clientSecret, publishableKey: data.publishableKey });
          setIsInitializing(false);
          onPayingChange?.(false);
          return;
        }
        throw new Error(checkoutErrorToUserMessage(envelope.error, t));
      }

      if ("provider" in data && data.provider === "fincra") {
        const fincraAmount = "amount" in data && typeof data.amount === "number" ? data.amount : undefined;
        const fincraCurrency = "currency" in data && typeof data.currency === "string" ? data.currency : undefined;
        trackEventOnce(
          APPLY_FUNNEL_EVENTS.paymentStarted,
          liveCheckoutParams({
            provider: "fincra",
            value: fincraAmount,
            currency: fincraCurrency,
          }),
          `${APPLY_FUNNEL_EVENTS.paymentStarted}:${applicationId}:fincra`,
        );
        if (data.mode === "inline" || ("key" in data && typeof data.key === "string" && data.key)) {
          onFincraInline?.(data as TFincraInlineCheckoutData);
          setIsInitializing(false);
          return;
        }
        const redirectUrl = "redirectUrl" in data ? data.redirectUrl : undefined;
        if (!redirectUrl) {
          throw new Error(checkoutErrorToUserMessage(envelope.error, t));
        }
        if (onFincraRedirect) {
          onFincraRedirect(redirectUrl);
        } else {
          window.location.assign(redirectUrl);
        }
        return;
      }

      if ("provider" in data && data.provider === "ziina") {
        if (!("embeddedUrl" in data) || !data.embeddedUrl) {
          throw new Error(checkoutErrorToUserMessage(envelope.error, t));
        }
        trackEventOnce(
          APPLY_FUNNEL_EVENTS.paymentStarted,
          liveCheckoutParams({ provider: "ziina" }),
          `${APPLY_FUNNEL_EVENTS.paymentStarted}:${applicationId}:ziina`,
        );
        onZiinaEmbedded?.(data.embeddedUrl);
        setIsInitializing(false);
        return;
      }

      trackEventOnce(
        APPLY_FUNNEL_EVENTS.paymentStarted,
        {
          application_id: applicationId,
          payment_provider: "paddle",
        },
        `${APPLY_FUNNEL_EVENTS.paymentStarted}:${applicationId}:paddle`,
      );

      if (!("transactionId" in data) || !data.transactionId) {
        throw new Error(checkoutErrorToUserMessage(envelope.error, t));
      }

      const { transactionId, clientToken } = data;

      const paddleEnv =
        process.env.NEXT_PUBLIC_PADDLE_ENVIRONMENT === "production" ? "production" : "sandbox";

      const paddle = await initializePaddle({
        environment: paddleEnv,
        token: clientToken || process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN || "",
        eventCallback: (event: PaddleEventData) => {
          const name =
            event.name ??
            (typeof (event as { event?: unknown }).event === "string"
              ? ((event as { event: string }).event as PaddleEventData["name"])
              : undefined);

          if (name === CheckoutEventNames.CHECKOUT_COMPLETED) {
            markSuccess();
            return;
          }

          if (name === CheckoutEventNames.CHECKOUT_UPDATED) {
            const status = event.data?.status;
            const terminal =
              status === CheckoutEventsStatus.COMPLETED ||
              status === CheckoutEventsStatus.PAID ||
              status === CheckoutEventsStatus.BILLED ||
              (typeof status === "string" &&
                ["completed", "paid", "billed"].includes(status.toLowerCase()));
            if (terminal) {
              markSuccess();
            }
            return;
          }

          if (name === CheckoutEventNames.CHECKOUT_CLOSED) {
            setIsInitializing(false);
            if (!paymentFinished.current) {
              onPayingChange?.(false);
              onCancel?.();
            }
            onOverlayClosed?.();
            return;
          }

          if (
            name === CheckoutEventNames.CHECKOUT_ERROR ||
            name === CheckoutEventNames.CHECKOUT_FAILED ||
            name === CheckoutEventNames.CHECKOUT_PAYMENT_FAILED ||
            name === CheckoutEventNames.CHECKOUT_PAYMENT_ERROR
          ) {
            const detail =
              "detail" in event && typeof (event as { detail?: string }).detail === "string"
                ? (event as { detail: string }).detail
                : t("checkout.errors.checkoutFailed");
            markFailure(detail);
          }
        },
      });

      if (!paddle) {
        throw new Error(t("checkout.errors.sdkFailed"));
      }

      paddle.Checkout.open({
        transactionId,
      });
    } catch (err: unknown) {
      console.error("Checkout error:", err);
      onPayingChange?.(false);
      onError?.(err instanceof Error ? err.message : t("checkout.errors.failedDot"));
      setIsInitializing(false);
    }
  };

  return (
    <ClientButton
      brand="cta"
      onClick={handleCheckout}
      disabled={disabled || isInitializing}
      aria-disabled={disabled || isInitializing}
      aria-describedby={describedBy ?? undefined}
      className={APPLY_PRIMARY_CTA_CLASS}
    >
      {isInitializing ? (
        <>
          <Loader2 className="me-2 size-5 animate-spin" />
          {t("payment.preparingCheckout")}
        </>
      ) : (
        t("payment.payAndSubmit")
      )}
    </ClientButton>
  );
}
