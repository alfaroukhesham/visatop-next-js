import { and, asc, eq, ne } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import type { DbTransaction } from "@/lib/db";
import { application, applicationParty, auditLog, payment, paymentEvent } from "@/lib/db/schema";
import {
  applyPaymentWebhookEvent,
  resolvePaymentRowForWebhook,
} from "@/lib/payments/apply-payment-webhook-event";
import { requirePaymentEventPayloadHashDedupeIndex } from "@/lib/payments/payment-webhook-db-guard";
import {
  classifyStripeRefund,
  matchStripeChargeToPayment,
  planStripeWebhookEffect,
  type TStripeParsedWebhook,
} from "@/lib/payments/stripe-webhook";
import { createRequestLogger } from "@/lib/logger";

export type TProcessStripeOutcome =
  | "applied"
  | "duplicate"
  | "mismatch"
  | "unknown_payment"
  | "ignored"
  | "already_settled"
  | "rejected_provider_mismatch";

const findStripePayment = async (tx: DbTransaction, parsed: Exclude<TStripeParsedWebhook, { kind: "ignored" }>) => {
  if (parsed.sessionId) {
    const [bySession] = await tx
      .select()
      .from(payment)
      .where(eq(payment.providerCheckoutId, parsed.sessionId))
      .limit(1);
    if (bySession) return bySession;
  }
  const paymentId = parsed.event.metadata.paymentId;
  if (paymentId) {
    const [byId] = await tx.select().from(payment).where(eq(payment.id, paymentId)).limit(1);
    if (byId) return byId;
  }
  if (parsed.paymentIntentId) {
    const [byIntent] = await tx
      .select()
      .from(payment)
      .where(eq(payment.providerTransactionId, parsed.paymentIntentId))
      .limit(1);
    if (byIntent) return byIntent;
  }
  return (await resolvePaymentRowForWebhook(tx, parsed.event)) ?? null;
};

export const processStripePaymentInTransaction = async (
  tx: DbTransaction,
  params: {
    parsed: TStripeParsedWebhook;
    payloadHash: string;
    requestId?: string | null;
  },
): Promise<{ outcome: TProcessStripeOutcome; firstPaidApplicationId: string | null }> => {
  const log = createRequestLogger(params.requestId);
  if (params.parsed.kind === "ignored") return { outcome: "ignored", firstPaidApplicationId: null };

  const payRow = await findStripePayment(tx, params.parsed);
  const chargeMatch =
    params.parsed.kind === "completed" && payRow
      ? matchStripeChargeToPayment({
          expectedAmountMinor: payRow.amount,
          expectedCurrency: payRow.currency,
          chargedAmountMinor: params.parsed.amountMinor,
          chargedCurrency: params.parsed.currency,
        })
      : "skipped";
  const plan = planStripeWebhookEffect({
    alreadyStored: false,
    parsedKind: params.parsed.kind,
    hasPayment: Boolean(payRow),
    chargeMatch,
    paymentStatus: payRow?.status ?? "",
  });

  if (plan === "unknown_payment" || !payRow) {
    log.info({ eventId: params.parsed.eventId }, "[webhooks/stripe] No matching payment");
    return { outcome: "unknown_payment", firstPaidApplicationId: null };
  }
  if (payRow.provider !== "stripe") {
    await tx.insert(auditLog).values({
      actorType: "system",
      actorId: null,
      action: "webhook_provider_mismatch",
      entityType: "payment",
      entityId: payRow.id,
      beforeJson: JSON.stringify({ paymentProvider: payRow.provider }),
      afterJson: JSON.stringify({ route: "webhooks/stripe", providerEventId: params.parsed.eventId }),
    });
    return { outcome: "rejected_provider_mismatch", firstPaidApplicationId: null };
  }
  if (plan === "already_settled") return { outcome: "already_settled", firstPaidApplicationId: null };

  await requirePaymentEventPayloadHashDedupeIndex(tx);
  const [inserted] = await tx
    .insert(paymentEvent)
    .values({
      id: createId(),
      paymentId: payRow.id,
      providerEventId: params.parsed.eventId || null,
      type: params.parsed.event.rawEventType,
      payloadHash: params.payloadHash,
      provider: "stripe",
      status: plan,
      signatureValid: true,
      matched: true,
    })
    .onConflictDoNothing({ target: paymentEvent.payloadHash })
    .returning({ id: paymentEvent.id });

  if (!inserted) return { outcome: "duplicate", firstPaidApplicationId: null };

  if (plan === "mismatch") {
    await tx.update(application).set({ adminAttentionRequired: true }).where(eq(application.id, payRow.applicationId));
    await tx.insert(auditLog).values({
      actorType: "system",
      actorId: null,
      action: "payment_amount_mismatch_flagged",
      entityType: "payment",
      entityId: payRow.id,
      beforeJson: JSON.stringify({
        expectedAmountMinor: payRow.amount.toString(),
        expectedCurrency: payRow.currency,
      }),
      afterJson: JSON.stringify({
        chargedAmountMinor: params.parsed.amountMinor,
        chargedCurrency: params.parsed.currency,
        providerEventId: params.parsed.eventId,
      }),
    });
    return { outcome: "mismatch", firstPaidApplicationId: null };
  }

  if (plan === "mark_refunded") {
    const refundKind = classifyStripeRefund({
      expectedAmountMinor: payRow.amount,
      expectedCurrency: payRow.currency,
      refundedAmountMinor: params.parsed.amountMinor,
      refundedCurrency: params.parsed.currency,
    });
    if (refundKind !== "full") {
      await tx.insert(auditLog).values({
        actorType: "system",
        actorId: null,
        action: refundKind === "partial" ? "payment_partial_refund_recorded" : "payment_refund_not_applied",
        entityType: "payment",
        entityId: payRow.id,
        beforeJson: JSON.stringify({
          status: payRow.status,
          expectedAmountMinor: payRow.amount.toString(),
          expectedCurrency: payRow.currency,
        }),
        afterJson: JSON.stringify({
          refundKind,
          refundedAmountMinor: params.parsed.amountMinor,
          refundedCurrency: params.parsed.currency,
          providerEventId: params.parsed.eventId,
        }),
      });
      if (refundKind !== "partial") {
        await tx
          .update(application)
          .set({ adminAttentionRequired: true })
          .where(eq(application.id, payRow.applicationId));
      }
      return {
        outcome: refundKind === "partial" ? "applied" : "mismatch",
        firstPaidApplicationId: null,
      };
    }
    const [appRow] = await tx.select().from(application).where(eq(application.id, payRow.applicationId)).limit(1);
    if (!appRow) return { outcome: "unknown_payment", firstPaidApplicationId: null };
    const partyMembers = appRow.partyId
      ? await tx
          .select()
          .from(application)
          .where(eq(application.partyId, appRow.partyId))
          .orderBy(asc(application.travelerIndex))
      : [];
    const members = partyMembers.length > 0 ? partyMembers : [appRow];
    await tx.update(payment).set({ status: "refunded" }).where(eq(payment.id, payRow.id));
    for (const member of members) {
      await tx.update(application).set({ paymentStatus: "refunded" }).where(eq(application.id, member.id));
    }
    if (appRow.partyId) {
      await tx
        .update(applicationParty)
        .set({ paymentStatus: "refunded" })
        .where(eq(applicationParty.id, appRow.partyId));
    }
    return { outcome: "applied", firstPaidApplicationId: null };
  }

  const [appRow] = await tx.select().from(application).where(eq(application.id, payRow.applicationId)).limit(1);
  if (!appRow) return { outcome: "unknown_payment", firstPaidApplicationId: null };

  if (params.parsed.paymentIntentId) {
    await tx
      .update(payment)
      .set({ providerTransactionId: params.parsed.paymentIntentId })
      .where(eq(payment.id, payRow.id));
  }

  if (plan === "mark_failed") {
    await tx
      .update(application)
      .set({ paymentStatus: "unpaid", checkoutState: "none" })
      .where(and(eq(application.id, payRow.applicationId), ne(application.paymentStatus, "paid")));
  }

  const applied = await applyPaymentWebhookEvent(
    tx,
    params.parsed.event,
    { ...payRow, providerTransactionId: params.parsed.paymentIntentId ?? payRow.providerTransactionId },
    appRow,
    params.parsed.eventId || params.parsed.event.providerPaymentId,
    { requestId: params.requestId },
  );
  return {
    outcome: "applied",
    firstPaidApplicationId: applied.didFirstPaidTransition ? payRow.applicationId : null,
  };
};
