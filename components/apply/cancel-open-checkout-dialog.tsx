"use client";

import { Loader2 } from "lucide-react";
import { useRef, type CSSProperties, type FC } from "react";
import { ClientButton } from "@/components/client/client-button";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Dialog portals to `document.body`, outside the client shell. Copy the shell font variables so headings are not the admin serif fallback. */
const customerPortalFontStyle = (): CSSProperties => {
  if (typeof document === "undefined") return {};
  const shell = document.querySelector<HTMLElement>("[data-ui='client']");
  if (!shell) return {};
  const computed = getComputedStyle(shell);
  const body = computed.getPropertyValue("--font-body").trim();
  const display = computed.getPropertyValue("--font-display").trim();
  const style: Record<string, string> = {};
  if (body) style["--font-body"] = body;
  if (display) style["--font-display"] = display;
  return style as CSSProperties;
};

interface ICancelOpenCheckoutDialogProps {
  open: boolean;
  pending: boolean;
  error: string | null;
  /** Widget success is confirming. Leave must not cancel that payment. */
  confirmDisabled?: boolean;
  onKeepPaying: () => void;
  onConfirm: () => void;
}

export const CancelOpenCheckoutDialog: FC<ICancelOpenCheckoutDialogProps> = ({
  open,
  pending,
  error,
  confirmDisabled = false,
  onKeepPaying,
  onConfirm,
}) => {
  const t = useCustomerT();
  const keepPayingRef = useRef<HTMLButtonElement>(null);
  const leaveBlocked = pending || confirmDisabled;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (!next) onKeepPaying();
      }}
    >
      <DialogContent
        role="alertdialog"
        initialFocus={keepPayingRef}
        className="theme-client max-w-[calc(100%-2rem)] text-foreground sm:max-w-md"
        style={customerPortalFontStyle()}
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle className="text-base! leading-none">{t("payment.leaveCheckoutTitle")}</DialogTitle>
          <DialogDescription>{t("payment.leaveCheckoutBody")}</DialogDescription>
        </DialogHeader>
        {error ? (
          <p className="text-error text-sm" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex flex-col gap-2 min-[1025px]:flex-row min-[1025px]:justify-end">
          <ClientButton
            ref={keepPayingRef}
            type="button"
            variant="outline"
            className="h-12 w-full border-border bg-background text-foreground min-[1025px]:w-auto"
            disabled={pending}
            onClick={onKeepPaying}
          >
            {t("payment.leaveCheckoutKeep")}
          </ClientButton>
          <ClientButton
            type="button"
            variant="default"
            className="h-12 w-full bg-primary text-primary-foreground min-[1025px]:w-auto"
            disabled={leaveBlocked}
            onClick={onConfirm}
          >
            {pending ? <Loader2 className="mr-2 inline size-4 animate-spin" aria-hidden /> : null}
            {t("payment.leaveCheckoutConfirm")}
          </ClientButton>
        </div>
      </DialogContent>
    </Dialog>
  );
};
