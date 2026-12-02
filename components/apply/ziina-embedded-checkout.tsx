"use client";

import { useEffect, useRef, useState, type FC } from "react";
import { ClientButton } from "@/components/client/client-button";
import { useCustomerLocale, useCustomerT } from "@/components/client/customer-i18n-provider";
import { trackClarityCheckout } from "@/lib/analytics/clarity-checkout";
import {
  buildZiinaEmbeddedCheckoutSrc,
  parseZiinaCheckoutSignal,
} from "@/lib/payments/ziina-embedded";

interface IZiinaEmbeddedCheckoutProps {
  embeddedUrl: string;
  confirming?: boolean;
  onCompleted: () => void;
  onFailed: () => void;
  onCanceled: () => void;
}

export const ZiinaEmbeddedCheckout: FC<IZiinaEmbeddedCheckoutProps> = ({
  embeddedUrl,
  confirming = false,
  onCompleted,
  onFailed,
  onCanceled,
}) => {
  const t = useCustomerT();
  const locale = useCustomerLocale();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const threeDsRef = useRef(false);
  const [reloadKey, setReloadKey] = useState(0);
  const src = buildZiinaEmbeddedCheckoutSrc(embeddedUrl, locale);

  useEffect(() => {
    trackClarityCheckout("checkout_open", "ziina");
  }, [embeddedUrl]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const signal = parseZiinaCheckoutSignal({
        event,
        expectedSource: iframeRef.current?.contentWindow ?? null,
      });
      if (!signal) return;
      if (signal.kind === "user_action") {
        threeDsRef.current = true;
        trackClarityCheckout("3ds_started", "ziina");
        return;
      }
      if (threeDsRef.current) {
        threeDsRef.current = false;
        trackClarityCheckout("3ds_finished", "ziina");
      }
      if (signal.status === "COMPLETED") onCompleted();
      if (signal.status === "FAILED") onFailed();
      if (signal.status === "CANCELED") {
        trackClarityCheckout("widget_closed", "ziina");
        onCanceled();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [onCompleted, onCanceled, onFailed]);

  return (
    <div className="mx-auto w-full max-w-[450px] space-y-3" data-clarity-mask="true">
      <div className="relative">
        <iframe
          key={reloadKey}
          ref={iframeRef}
          id="ziina-checkout"
          title={t("payment.iframeTitle")}
          src={src}
          className="h-[820px] w-full border-0"
          allow="payment"
          onLoad={() => trackClarityCheckout("widget_opened", "ziina")}
        />
        {confirming ? (
          <div
            className="absolute inset-0 flex items-center justify-center bg-card/90 px-4"
            role="status"
            aria-live="polite"
          >
            <p className="text-center text-sm font-medium text-foreground">{t("checkout.confirmingWithServers")}</p>
          </div>
        ) : null}
      </div>
      <ClientButton
        type="button"
        className="h-12 w-full text-lg font-bold"
        disabled={confirming}
        onClick={() => setReloadKey((key) => key + 1)}
      >
        {t("payment.continueFincraPayment")}
      </ClientButton>
    </div>
  );
};
