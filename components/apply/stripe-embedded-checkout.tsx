"use client";

import { useEffect, useState, type FC, type ReactNode } from "react";

interface IStripeEmbeddedCheckoutProps {
  publishableKey: string;
  clientSecret: string;
}

export const StripeEmbeddedCheckoutMount: FC<IStripeEmbeddedCheckoutProps> = ({
  publishableKey,
  clientSecret,
}) => {
  const [node, setNode] = useState<ReactNode>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [{ loadStripe }, stripeReact] = await Promise.all([
        import("@stripe/stripe-js"),
        import("@stripe/react-stripe-js"),
      ]);
      if (cancelled) return;
      const stripe = await loadStripe(publishableKey);
      if (!stripe || cancelled) return;
      const { EmbeddedCheckoutProvider, EmbeddedCheckout } = stripeReact;
      setNode(
        <EmbeddedCheckoutProvider stripe={stripe} options={{ clientSecret }}>
          <EmbeddedCheckout />
        </EmbeddedCheckoutProvider>,
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [publishableKey, clientSecret]);

  return (
    <div className="min-h-24 w-full min-w-0" data-testid="stripe-embedded-checkout">
      {node}
    </div>
  );
};
