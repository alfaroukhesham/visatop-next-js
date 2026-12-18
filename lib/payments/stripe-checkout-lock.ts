import { and, desc, eq, inArray, ne } from "drizzle-orm";
import type { DbTransaction } from "@/lib/db";
import { application, auditLog, payment } from "@/lib/db/schema";
import {
  sanitizePaymentFailureCode,
  sanitizePaymentFailureMessage,
} from "@/lib/payments/payment-failure-info";

export const loadOpenStripePayment = async (tx: DbTransaction, applicationIds: string[]) => {
  if (applicationIds.length === 0) return null;
  const [row] = await tx
    .select()
    .from(payment)
    .where(
      and(
        inArray(payment.applicationId, applicationIds),
        eq(payment.provider, "stripe"),
        eq(payment.status, "checkout_created"),
      ),
    )
    .orderBy(desc(payment.createdAt))
    .limit(1);
  return row ?? null;
};

export const abandonStripeCheckoutLock = async (
  tx: DbTransaction,
  params: {
    memberIds: string[];
    paymentId: string;
    reason: string;
    failureMessage?: string | null;
    requestId?: string | null;
  },
): Promise<void> => {
  await tx
    .update(application)
    .set({ checkoutState: "none", paymentStatus: "unpaid" })
    .where(and(inArray(application.id, params.memberIds), ne(application.paymentStatus, "paid")));
  const failureCode = sanitizePaymentFailureCode(params.reason) ?? "failed";
  await tx
    .update(payment)
    .set({
      status: "failed",
      failureCode,
      failureMessage: sanitizePaymentFailureMessage(params.failureMessage),
    })
    .where(and(eq(payment.id, params.paymentId), ne(payment.status, "paid")));
  await tx.insert(auditLog).values({
    actorType: "system",
    actorId: null,
    action: "payment_stripe_checkout_abandoned",
    entityType: "payment",
    entityId: params.paymentId,
    afterJson: JSON.stringify({ reason: params.reason, failureCode, requestId: params.requestId ?? null }),
  });
};
