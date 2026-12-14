"use client";

import type { FC } from "react";
import { ApplyCompactStickySlot } from "@/components/apply/apply-compact-sticky-slot";
import { APPLY_PRIMARY_CTA_CLASS } from "@/components/apply/apply-primary-cta";
import { APPLY_STICKY_CTA_MEDIA_QUERY } from "@/components/apply/apply-ready-continue";
import { ClientButton } from "@/components/client/client-button";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import { buttonVariants } from "@/components/ui/button-variants";
import { useNarrowViewport } from "@/lib/client/use-narrow-viewport";
import { cn } from "@/lib/utils";

interface IFincraHostedFallbackProps {
  /** `opening` is the in-app same-tab path. `watchdog` is the inline timeout. */
  variant: "opening" | "watchdog";
  continueHref?: string | null;
  continuing?: boolean;
  onContinue?: () => void;
  copied?: boolean;
  copyFailed?: boolean;
  onCopyLink?: () => void;
}

export const FincraHostedFallback: FC<IFincraHostedFallbackProps> = ({
  variant,
  continueHref,
  continuing = false,
  onContinue,
  copied = false,
  copyFailed = false,
  onCopyLink,
}) => {
  const t = useCustomerT();
  const compact = useNarrowViewport(APPLY_STICKY_CTA_MEDIA_QUERY);
  const message = variant === "opening" ? t("payment.fincraOpeningHosted") : t("payment.fincraWatchdog");
  const label = t("payment.fincraContinueHosted");
  const href = continueHref?.trim() || "";
  const continueClass = compact
    ? cn(APPLY_PRIMARY_CTA_CLASS, "w-full sm:w-full sm:min-w-0 sm:order-none")
    : "inline-flex h-auto min-h-12 w-full items-center justify-center whitespace-normal px-3 text-center text-lg font-bold leading-snug";

  return (
    <div className={cn("mx-auto w-full max-w-[450px] space-y-3 py-4 text-center", compact ? "px-0" : "px-4")}>
      <p className="text-muted-foreground text-sm" role={variant === "watchdog" ? "alert" : "status"}>
        {message}
      </p>
      <ApplyCompactStickySlot
        inline={
          href ? (
            <a href={href} className={cn(buttonVariants({ variant: "default" }), continueClass)}>
              {label}
            </a>
          ) : (
            <ClientButton type="button" className={continueClass} disabled={continuing} onClick={onContinue}>
              {label}
            </ClientButton>
          )
        }
        sticky={
          href ? (
            <a href={href} className={cn(buttonVariants({ variant: "default" }), continueClass, "w-full")}>
              {label}
            </a>
          ) : (
            <ClientButton type="button" className={cn(continueClass, "w-full")} disabled={continuing} onClick={onContinue}>
              {label}
            </ClientButton>
          )
        }
      />
      {href && onCopyLink ? (
        <ClientButton
          type="button"
          variant="ghost"
          className="h-11 w-full text-base font-medium"
          onClick={onCopyLink}
        >
          {copied ? t("payment.fincraLinkCopied") : t("payment.fincraCopyLink")}
        </ClientButton>
      ) : null}
      {copyFailed && href ? (
        <p role="alert" className="text-foreground text-sm">
          {t("payment.fincraCopyFailed")}
          <span className="mt-1 block break-all text-start font-medium">{href}</span>
        </p>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {copied ? t("payment.fincraLinkCopied") : ""}
      </p>
    </div>
  );
};
