import { and, desc, eq } from "drizzle-orm";
import type { InferSelectModel } from "drizzle-orm";
import { application } from "@/lib/db/schema";
import type { DbTransaction } from "@/lib/db";
import { withSystemDbActor } from "@/lib/db/actor-context";
import { payment } from "@/lib/db/schema/payments";
import { priceQuote } from "@/lib/db/schema/applications";
import {
  toPublicApplication,
  type TApplicationCharge,
  type TCheckoutOffer,
} from "@/lib/applications/public-application";
import { parseQuoteCurrency } from "@/lib/pricing/catalog-currency";
import { resolveCheckoutOfferDecision } from "@/lib/payments/resolve-checkout-provider";
import { getActivePaymentProvider } from "@/lib/payments/resolve-payment-provider";
import { loadPublicPaymentChoices } from "@/lib/payments/load-applicant-payment-choices";

/** Paid payment first, else the latest locked checkout quote. */
export const loadLatestApplicationCharge = async (
  tx: DbTransaction,
  applicationId: string,
): Promise<TApplicationCharge | null> => {
  const [paid] = await tx
    .select({
      amountMinor: payment.amount,
      currency: payment.currency,
    })
    .from(payment)
    .where(and(eq(payment.applicationId, applicationId), eq(payment.status, "paid")))
    .orderBy(desc(payment.updatedAt))
    .limit(1);

  if (paid) {
    return { amountMinor: paid.amountMinor, currency: paid.currency };
  }

  const [quote] = await tx
    .select({
      amountMinor: priceQuote.totalAmount,
      currency: priceQuote.currency,
    })
    .from(priceQuote)
    .where(eq(priceQuote.applicationId, applicationId))
    .orderBy(desc(priceQuote.lockedAt))
    .limit(1);

  if (!quote) return null;
  return { amountMinor: quote.amountMinor, currency: quote.currency };
};

export const loadCheckoutOffer = async (
  tx: DbTransaction,
  row: InferSelectModel<typeof application>,
): Promise<TCheckoutOffer> => {
  const members = row.partyId
    ? await tx
        .select({
          nationalityCode: application.nationalityCode,
          serviceId: application.serviceId,
        })
        .from(application)
        .where(eq(application.partyId, row.partyId))
    : [{ nationalityCode: row.nationalityCode, serviceId: row.serviceId }];
  const offer = await resolveCheckoutOfferDecision(tx, {
    nationalityCode: row.nationalityCode,
    selectedCurrency: row.catalogCurrency,
    members,
    defaultProvider: getActivePaymentProvider(),
  });
  if (!offer.ok) {
    return {
      provider: "stripe",
      currency: parseQuoteCurrency(row.catalogCurrency),
    };
  }
  return { provider: offer.decision.provider, currency: offer.decision.quoteCurrency };
};

export const toPublicApplicationWithCharge = async (
  row: InferSelectModel<typeof application>,
  t?: (key: string) => string,
) => {
  const { charge, checkoutOffer, paymentChoices } = await withSystemDbActor(async (tx) => ({
    charge: await loadLatestApplicationCharge(tx, row.id),
    checkoutOffer: await loadCheckoutOffer(tx, row),
    paymentChoices: await loadPublicPaymentChoices(tx, row),
  }));
  return toPublicApplication(row, charge, t, checkoutOffer, paymentChoices);
};
