"use client";

import type { FC } from "react";
import { ClientButton } from "@/components/client/client-button";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

interface IFincraHostedFallbackProps {
  /** `opening` is the in-app same-tab path. `watchdog` is the inline timeout. */
  variant: "opening" | "watchdog";
  continueHref?: string | null;
  continuing?: boolean;
  onContinue?: () => void;
  copied?: boolean;
  onCopyLink?: () => void;
}

export const FincraHostedFallback: FC<IFincraHostedFallbackProps> = ({
  variant,
  continueHref,
  continuing = false,
  onContinue,
  copied = false,
  onCopyLink,
}) => {
  const t = useCustomerT();
  const message = variant === "opening" ? t("payment.fincraOpeningHosted") : t("payment.fincraWatchdog");
  const label = t("payment.fincraContinueHosted");
  const href = continueHref?.trim() || "";

  return (
    <div className="mx-auto w-full max-w-[450px] space-y-3 px-4 py-4 text-center">
      <p className="text-muted-foreground text-sm" role="status">
        {message}
      </p>
      {href ? (
        <a
          href={href}
          className={cn(
            buttonVariants({ variant: "default" }),
            "inline-flex h-auto min-h-12 w-full items-center justify-center whitespace-normal px-3 text-center text-lg font-bold leading-snug",
          )}
        >
          {label}
        </a>
      ) : (
        <ClientButton
          type="button"
          className="h-auto min-h-12 w-full whitespace-normal px-3 text-center text-lg font-bold leading-snug"
          disabled={continuing}
          onClick={onContinue}
        >
          {label}
        </ClientButton>
      )}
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
    </div>
  );
};
