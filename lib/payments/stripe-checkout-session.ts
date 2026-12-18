import { and, desc, eq } from "drizzle-orm";
import { withSystemDbActor } from "@/lib/db/actor-context";
import type { DbTransaction } from "@/lib/db";
import { payment } from "@/lib/db/schema";
import { getStripeServerConfig } from "@/lib/payments/resolve-payment-provider";
import { abandonStripeCheckoutLock } from "@/lib/payments/stripe-checkout-lock";
import { retrieveStripeEmbeddedCheckout } from "@/lib/payments/stripe-client";

export const resolveStripeCheckoutSession = async (
  tx: DbTransaction,
  applicationId: string,
): Promise<{ kind: "none" } | { kind: "stripe_summary"; provider: "stripe"; currency: string }> => {
  const [row] = await tx
    .select({ currency: payment.currency })
    .from(payment)
    .where(
      and(
        eq(payment.applicationId, applicationId),
        eq(payment.provider, "stripe"),
        eq(payment.status, "checkout_created"),
      ),
    )
    .orderBy(desc(payment.createdAt))
    .limit(1);
  if (!row) return { kind: "none" };
  return { kind: "stripe_summary", provider: "stripe", currency: row.currency };
};

export type TStripeLockedRetry = {
  kind: "stripe_locked_retry";
  paymentId: string;
  sessionId: string | null;
  memberIds: string[];
};

export const resumeStripeLockedCheckout = async (
  retry: TStripeLockedRetry,
  requestId: string | null,
): Promise<
  | { kind: "open"; clientSecret: string; publishableKey: string }
  | { kind: "complete" }
  | { kind: "released" }
> => {
  const cfg = getStripeServerConfig();
  if (!retry.sessionId) {
    await withSystemDbActor((tx) =>
      abandonStripeCheckoutLock(tx, {
        memberIds: retry.memberIds,
        paymentId: retry.paymentId,
        reason: "missing_session",
        requestId,
      }),
    );
    return { kind: "released" };
  }
  const session = await retrieveStripeEmbeddedCheckout({
    secretKey: cfg.secretKey,
    sessionId: retry.sessionId,
  });
  if (session.status === "open") {
    return { kind: "open", clientSecret: session.clientSecret, publishableKey: cfg.publishableKey };
  }
  if (session.status === "complete") return { kind: "complete" };
  await withSystemDbActor((tx) =>
    abandonStripeCheckoutLock(tx, {
      memberIds: retry.memberIds,
      paymentId: retry.paymentId,
      reason: "session_expired",
      requestId,
    }),
  );
  return { kind: "released" };
};
