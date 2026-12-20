"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import type { FC } from "react";
import { useCustomerLocale, useCustomerT } from "@/components/client/customer-i18n-provider";
import { ExtrasBreakdown, type TExtrasVisaNameInput } from "@/components/apply/extras-breakdown";
import { ProcessingSpeedLine } from "@/components/apply/processing-speed-line";
import { useCheckoutQuoteOptional } from "@/components/apply/checkout-quote-provider";
import { usePaymentDisplayCurrency } from "@/components/apply/payment-display-currency";
import {
  extraByKey,
  formatArrivalDate,
  formatMinorAmount,
  localizedExtraCopy,
  type TClientQuotePreview,
} from "@/lib/apply/checkout-extras-ui";
import { insuranceStepOffered } from "@/lib/checkout-extras/party-insurance";
import { MOBILE_CHECKOUT_MEDIA_QUERY, scrollToTarget } from "@/lib/apply/mobile-checkout-submit";
import { useNarrowViewport } from "@/lib/client/use-narrow-viewport";

interface IPayOrderSummaryProps {
  applicationId: string;
  visaNames: readonly TExtrasVisaNameInput[];
  /** Screenshot fixture. The payment page leaves this unset and uses the live quote. */
  previewOverride?: TClientQuotePreview | null;
  /** The payment page shows the visa total in the summary card instead. */
  showLineItems?: boolean;
}

export const PayOrderSummary: FC<IPayOrderSummaryProps> = ({
  applicationId,
  visaNames,
  previewOverride,
  showLineItems = true,
}) => {
  const t = useCustomerT();
  const locale = useCustomerLocale();
  const mobile = useNarrowViewport(MOBILE_CHECKOUT_MEDIA_QUERY);
  const quote = useCheckoutQuoteOptional();
  const displayCurrency = usePaymentDisplayCurrency();
  const preview = previewOverride ?? quote?.preview ?? null;
  if (!preview) return null;
  const offered = insuranceStepOffered(preview);
  const locked = Boolean(quote?.locked || quote?.paying);
  const extrasHref = `/apply/applications/${encodeURIComponent(applicationId)}/extras`;
  const fastPromise = localizedExtraCopy(
    extraByKey(preview, "fast_track")?.promiseI18n ?? null,
    locale,
    "",
  );
  const hasInsurance = preview.extraLines.some((line) => line.key === "travel_insurance");
  const dateLabel = preview.travelDate
    ? formatArrivalDate(preview.travelDate, locale)
    : t("extras.notSet");
  const arrivalLabel = `${t("extras.arrivalLabel")}${locale === "fr" ? "\u00a0:" : ":"}`;
  const changeExtras = offered ? <ChangeExtras href={extrasHref} locked={locked} /> : null;
  const selectedCurrency = displayCurrency?.currency?.trim().toUpperCase() ?? "";
  const selectedTotal =
    selectedCurrency && selectedCurrency !== preview.currency.toUpperCase()
      ? displayCurrency?.total
      : null;
  const selectedTotalText =
    selectedTotal && selectedTotal.currency.toUpperCase() === selectedCurrency ? selectedTotal.text : null;
  const totalText =
    selectedCurrency && selectedCurrency !== preview.currency.toUpperCase()
      ? selectedTotalText
      : formatMinorAmount(preview.totalAmountMinor, preview.currency, locale, "code");

  return (
    <section aria-labelledby="pay-order-title" className="space-y-4" data-testid="pay-order">
      <h2
        id="pay-order-title"
        tabIndex={-1}
        className="font-heading text-foreground text-base font-semibold outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 md:text-lg"
      >
        <span className="min-[1025px]:hidden">{t("payment.orderTitle")}</span>
        <span className="hidden min-[1025px]:inline">{t("payment.tripDetailsTitle")}</span>
      </h2>
      {preview.insuranceRemoved ? (
        <p className="border-secondary/30 bg-accent text-foreground rounded-[12px] border p-3 text-sm" role="status">
          {t("extras.removed")}
        </p>
      ) : null}
      <div className="border-border bg-card rounded-[12px] border p-4 shadow-[0_4px_20px_rgba(0,0,0,0.06)] sm:p-5">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-2 text-sm min-[1025px]:max-w-md min-[1025px]:grid-cols-[auto_1fr] min-[1025px]:gap-x-3">
          {showLineItems ? (
          <div className="col-span-2 min-[1025px]:hidden" data-testid="pay-order-lines">
            <ExtrasBreakdown
              preview={preview}
              visaNames={visaNames}
              updating={Boolean(quote?.updating)}
              updatingMode="when-updating"
              insuranceMode="when-added"
              announcement={null}
              live={false}
              omitTotal
            />
          </div>
          ) : null}
          {offered ? (
            <div className="col-span-2 min-[1025px]:contents" data-testid="pay-order-extras">
              <span className="text-muted-foreground hidden min-[1025px]:block">{t("extras.recap.insurance")}</span>
              <div className="flex min-h-11 flex-nowrap items-center justify-between gap-3 min-[1025px]:block min-[1025px]:min-h-0">
                <span className="text-foreground hidden min-[1025px]:inline">
                  {hasInsurance ? t("extras.recap.added") : t("extras.recap.notAdded")}
                  {" · "}
                </span>
                {!hasInsurance ? (
                  <p className="text-muted-foreground whitespace-nowrap min-[1025px]:hidden">{t("extras.noExtras")}</p>
                ) : null}
                {changeExtras ? <div className="flex shrink-0 justify-end min-[1025px]:inline">{changeExtras}</div> : null}
              </div>
            </div>
          ) : null}
          <ProcessingSpeedLine
            speed={preview.processingSpeed}
            fastTrackPromise={fastPromise || null}
            layout="pair"
          />
          <span className="text-muted-foreground whitespace-nowrap">{arrivalLabel}</span>
          <span className="text-foreground text-end min-[1025px]:text-start">
            <bdi>{dateLabel}</bdi>
          </span>
          <div className="col-span-2 space-y-2 min-[1025px]:hidden" data-testid="pay-order-total">
            <div className="border-border flex min-h-6 items-baseline justify-between gap-3 border-t pt-3 text-sm">
              <p className="text-foreground font-bold">{t("extras.recap.total")}</p>
              <p className="text-foreground shrink-0 text-end text-base font-bold tabular-nums">
                {totalText ? <bdi>{totalText}</bdi> : null}
              </p>
            </div>
            {quote?.updating ? (
              <p className="text-muted-foreground flex min-h-6 items-center gap-2 text-sm">
                <Loader2 className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
                <span>{t("extras.recap.updating")}</span>
              </p>
            ) : null}
          </div>
        </div>
        {mobile ? (
          <button
            type="button"
            data-testid="continue-to-payment"
            className="bg-primary text-primary-foreground mt-3 flex h-[52px] w-full items-center justify-center rounded-[5px] px-4 text-base font-semibold uppercase tracking-wide"
            onClick={() => {
              const target = document.getElementById("payment-view-start");
              if (!(target instanceof HTMLElement)) return;
              scrollToTarget(target, () => {
                const heading = document.getElementById("payment-details-title");
                if (heading instanceof HTMLElement) heading.focus({ preventScroll: true });
                const live = document.getElementById("payment-jump-status");
                if (live) live.textContent = t("payment.jumpAnnouncement");
              });
            }}
          >
            {t("payment.continueToPayment")}
          </button>
        ) : null}
        <p id="payment-jump-status" data-testid="payment-jump-status" role="status" aria-live="polite" className="sr-only" />
        {locked ? <p className="text-muted-foreground mt-2 text-sm">{t("extras.locked")}</p> : null}
      </div>
    </section>
  );
};

const ChangeExtras: FC<{ href: string; locked: boolean }> = ({ href, locked }) => {
  const t = useCustomerT();
  if (locked) {
    return (
      <span className="text-muted-foreground inline-flex min-h-11 items-center text-sm min-[1025px]:min-h-0 min-[1025px]:py-3 min-[1025px]:-my-3" aria-disabled="true">
        {t("extras.changeExtras")}
      </span>
    );
  }
  return (
    <Link href={href} className="text-secondary inline-flex min-h-11 items-center whitespace-nowrap text-sm underline min-[1025px]:min-h-0 min-[1025px]:py-3 min-[1025px]:-my-3">
      {t("extras.changeExtras")}
    </Link>
  );
};
