"use client";

import type { FC } from "react";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import { MOBILE_CHECKOUT_MEDIA_QUERY, scrollToTarget } from "@/lib/apply/mobile-checkout-submit";
import { useNarrowViewport } from "@/lib/client/use-narrow-viewport";

interface IMobilePaymentStepLineProps {
  step: number;
  total: number;
}

export const MobilePaymentStepLine: FC<IMobilePaymentStepLineProps> = ({ step, total }) => {
  const t = useCustomerT();
  const mobile = useNarrowViewport(MOBILE_CHECKOUT_MEDIA_QUERY);
  if (!mobile) return null;
  const progress = total > 0 ? Math.min(100, Math.round((step / total) * 100)) : 0;
  const reviewOrder = () => {
    const target = document.getElementById("pay-order-title");
    if (!(target instanceof HTMLElement)) return;
    scrollToTarget(target, () => target.focus());
  };

  return (
    <div
      id="payment-view-start"
      data-testid="payment-step-line"
      className="scroll-mt-2 flex h-11 items-center gap-3"
    >
      <p className="text-foreground shrink-0 text-sm font-semibold">
        {t("steps.meta", { n: step, total, label: t("steps.pay") })}
      </p>
      <span className="bg-border h-1 min-w-6 flex-1 overflow-hidden rounded-full" aria-hidden>
        <span className="bg-secondary block h-full" style={{ width: `${progress}%` }} />
      </span>
      <button
        type="button"
        className="text-secondary min-h-11 shrink-0 text-sm font-semibold underline"
        onClick={reviewOrder}
      >
        {t("payment.reviewOrder")}
      </button>
    </div>
  );
};
