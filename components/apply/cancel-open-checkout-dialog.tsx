"use client";

import { Loader2 } from "lucide-react";
import { useRef, type FC } from "react";
import { ClientButton } from "@/components/client/client-button";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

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
        className="max-w-[calc(100%-2rem)] sm:max-w-md"
        showCloseButton={false}
      >
        <DialogHeader>
          <DialogTitle>{t("payment.leaveCheckoutTitle")}</DialogTitle>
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
            className="h-12 w-full min-[1025px]:w-auto"
            disabled={pending}
            onClick={onKeepPaying}
          >
            {t("payment.leaveCheckoutKeep")}
          </ClientButton>
          <ClientButton
            type="button"
            className="h-12 w-full min-[1025px]:w-auto"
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
