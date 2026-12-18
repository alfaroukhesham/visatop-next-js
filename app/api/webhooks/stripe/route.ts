import { headers } from "next/headers";
import { jsonError, jsonOk } from "@/lib/api/response";
import { withSystemDbActor } from "@/lib/db/actor-context";
import { computePaymentEventPayloadHash } from "@/lib/payments/payment-event-hash";
import {
  isPostgresOnConflictMissingConstraintError,
  PaymentWebhookSchemaDeploymentError,
} from "@/lib/payments/payment-webhook-db-guard";
import { processStripePaymentInTransaction } from "@/lib/payments/process-stripe-payment";
import { getStripeServerConfig } from "@/lib/payments/resolve-payment-provider";
import { parseStripeWebhook, verifyStripeWebhookSignature } from "@/lib/payments/stripe-webhook";
import { scheduleZiinaPaidSideEffects } from "@/lib/payments/ziina-payment-side-effects";
import { markWebhookReceivedNow, PLATFORM_KEY_LAST_WEBHOOK_STRIPE } from "@/lib/payments/webhook-health";
import { createRequestLogger } from "@/lib/logger";

export const runtime = "nodejs";

export const POST = async (req: Request) => {
  const [bodyText, hdrs] = await Promise.all([req.text(), headers()]);
  const requestId = hdrs.get("x-request-id");
  const log = createRequestLogger(requestId);
  const signature = req.headers.get("stripe-signature");

  let webhookSecret = "";
  try {
    webhookSecret = getStripeServerConfig().webhookSecret;
  } catch {
    if (process.env.NODE_ENV === "production") {
      return jsonError("WEBHOOK_SECRET_NOT_CONFIGURED", "Stripe webhook secret is not configured", {
        status: 503,
        requestId,
      });
    }
    return jsonError("WEBHOOK_SIGNATURE_INVALID", "Invalid or missing Stripe webhook signature", {
      status: 401,
      requestId,
    });
  }

  if (!verifyStripeWebhookSignature(bodyText, signature, webhookSecret)) {
    log.warn({ marker: "webhook_signature_rejected" }, "[webhooks/stripe] Invalid webhook signature");
    return jsonError("WEBHOOK_SIGNATURE_INVALID", "Invalid Stripe webhook signature", {
      status: 401,
      requestId,
    });
  }

  const parsed = parseStripeWebhook(bodyText);
  const payloadHash = computePaymentEventPayloadHash("stripe", bodyText);

  try {
    const result = await withSystemDbActor(async (tx) => {
      await markWebhookReceivedNow(tx, PLATFORM_KEY_LAST_WEBHOOK_STRIPE);
      return processStripePaymentInTransaction(tx, { parsed, payloadHash, requestId });
    });
    if (result.firstPaidApplicationId) {
      scheduleZiinaPaidSideEffects(result.firstPaidApplicationId, requestId);
    }
    log.info({ outcome: result.outcome, kind: parsed.kind }, "[webhooks/stripe] Webhook recorded");
    return jsonOk({ received: true, outcome: result.outcome }, { requestId });
  } catch (e) {
    if (e instanceof PaymentWebhookSchemaDeploymentError || isPostgresOnConflictMissingConstraintError(e)) {
      return jsonError("SERVICE_UNAVAILABLE", "Payment webhook storage is not migrated", {
        status: 503,
        requestId,
        details: { code: "payment_event_dedupe_index_missing" },
      });
    }
    log.error({ err: e }, "[webhooks/stripe] Failed to record webhook");
    throw e;
  }
};
