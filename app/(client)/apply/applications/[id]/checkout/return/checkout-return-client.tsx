"use client";

import { useEffect, useRef, useState, type FC } from "react";
import Link from "next/link";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { redirectToSubmittedApplication } from "./actions";
import { CheckoutWaitProgress } from "@/components/apply/checkout-wait-progress";
import { ClientButton } from "@/components/client/client-button";
import { ClientCenteredStatus } from "@/components/client/client-loading";
import { ClarityApplicationTracker } from "@/components/analytics/clarity-application-tracker";
import { trackApplyPaymentCompleted } from "@/lib/analytics/gtag-client";
import { fetchApiEnvelope } from "@/lib/portal/fetch-envelope";
import { apiHref } from "@/lib/app-href";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import { PaymentWhatsAppHelp } from "@/components/apply/payment-whatsapp-help";

type TAppPoll = {
  paymentStatus: string;
  nationalityCode?: string | null;
  catalogCurrency?: string | null;
  chargedAmountMajor?: number | null;
  chargedCurrency?: string | null;
  checkoutOffer?: { provider?: string } | null;
};

interface ICheckoutReturnClientProps {
  applicationId: string;
}

const TRANSIENT_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

const returnTokenHeaders = (): HeadersInit | undefined => {
  if (typeof window === "undefined") return undefined;
  const token = new URLSearchParams(window.location.search).get("crt");
  return token ? { "x-checkout-return-token": token } : undefined;
};

export const CheckoutReturnClient: FC<ICheckoutReturnClientProps> = ({ applicationId }) => {
  const t = useCustomerT();
  const [message, setMessage] = useState(t("checkout.confirmingPayment"));
  const [hardFailure, setHardFailure] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [observed, setObserved] = useState<{
    paymentStatus?: string | null;
    nationalityCode?: string | null;
    currency?: string | null;
  }>({});
  const startedAt = useRef(0);
  const nextDelayMs = useRef(1000);
  const paymentCompletedFired = useRef(false);

  useEffect(() => {
    startedAt.current = Date.now();
    nextDelayMs.current = 1000;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const schedule = (fn: () => void) => {
      const delay = Math.min(nextDelayMs.current, 2000);
      nextDelayMs.current = Math.min(nextDelayMs.current + 250, 2000);
      timer = setTimeout(fn, delay);
    };

    const pollOnce = async () => {
      try {
        if (cancelled) return;
        const elapsed = Date.now() - startedAt.current;
        if (elapsed > 120_000) {
          setMessage(t("checkout.takingLonger"));
          return;
        }

        const headers = returnTokenHeaders();
        const reconcile = await fetchApiEnvelope<{ reconciled?: boolean }>(
          apiHref(`/applications/${encodeURIComponent(applicationId)}/checkout/reconcile`),
          { method: "POST", headers },
        );
        if (!reconcile.ok) {
          if (TRANSIENT_STATUS.has(reconcile.status)) {
            if (!cancelled) schedule(pollOnce);
            return;
          }
          if (!cancelled) setHardFailure(true);
          return;
        }

        const res = await fetchApiEnvelope<{ application: TAppPoll }>(
          apiHref(`/applications/${encodeURIComponent(applicationId)}`),
          { headers },
        );
        if (cancelled) return;
        if (!res.ok) {
          if (TRANSIENT_STATUS.has(res.status)) {
            if (!cancelled) schedule(pollOnce);
            return;
          }
          if (!cancelled) setHardFailure(true);
          return;
        }

        const polled = res.data.application;
        const ps = polled.paymentStatus;
        const currency = polled.chargedCurrency || polled.catalogCurrency || null;
        setObserved({
          paymentStatus: ps,
          nationalityCode: polled.nationalityCode ?? null,
          currency,
        });
        if (ps === "paid") {
          if (!paymentCompletedFired.current) {
            paymentCompletedFired.current = true;
            trackApplyPaymentCompleted({
              applicationId,
              paymentProvider: res.data.application.checkoutOffer?.provider ?? "ziina",
              value: res.data.application.chargedAmountMajor ?? undefined,
              currency: res.data.application.chargedCurrency ?? undefined,
            });
          }
          await redirectToSubmittedApplication(applicationId);
          return;
        }
        if (ps !== "checkout_created") {
          setMessage(t("checkout.notConfirmedYet"));
          return;
        }

        if (!cancelled) schedule(pollOnce);
      } catch (err) {
        if (isRedirectError(err)) throw err;
        if (!cancelled) schedule(pollOnce);
      }
    };

    void pollOnce();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [applicationId, attempt, t]);

  return (
    <div className="mx-auto max-w-lg px-4">
      <ClarityApplicationTracker
        applicationId={applicationId}
        paymentStatus={observed.paymentStatus}
        nationalityCode={observed.nationalityCode}
        currency={observed.currency}
      />
      {hardFailure ? (
        <div className="space-y-3 py-8 text-center">
          <p role="alert" className="text-foreground text-sm">
            {t("checkout.pollFailed")}
          </p>
          <ClientButton type="button" className="mx-auto h-12 min-h-12 px-6" onClick={() => {
            setHardFailure(false);
            setMessage(t("checkout.confirmingPayment"));
            setAttempt((current) => current + 1);
          }}>
            {t("checkout.retry")}
          </ClientButton>
        </div>
      ) : (
        <>
          <ClientCenteredStatus label={message} />
          <CheckoutWaitProgress active label={t("checkout.stillConfirming")} />
        </>
      )}
      <PaymentWhatsAppHelp />
      <p className="text-center">
        <Link
          href={`/apply/applications/${encodeURIComponent(applicationId)}/payment`}
          className="text-link text-sm font-medium"
        >
          {t("checkout.backToPayment")}
        </Link>
      </p>
    </div>
  );
};
