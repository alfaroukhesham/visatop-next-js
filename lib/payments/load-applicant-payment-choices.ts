import { eq } from "drizzle-orm";
import type { InferSelectModel } from "drizzle-orm";
import { loadVisibleCatalogCurrencies } from "@/lib/catalog/load-visible-catalog-currencies";
import type { DbTransaction } from "@/lib/db";
import { application } from "@/lib/db/schema";
import type { TPublicPaymentChoice } from "@/lib/applications/public-application";
import { getLocalCheckoutByNationality } from "@/lib/payments/local-checkout-config";
import { listApplicantPaymentChoices } from "@/lib/payments/applicant-payment-choices";
import { membersHaveStoredPricesInCurrency } from "@/lib/payments/resolve-checkout-provider";
import { sumCheckoutTotals } from "@/lib/payments/party-checkout-total";
import { resolveCheckoutTotal } from "@/lib/pricing/resolve-customer-catalog-price";

type TApplicationRow = InferSelectModel<typeof application>;

const quoteCurrencyMinor = async (
  tx: DbTransaction,
  members: Array<{ nationalityCode: string; serviceId: string }>,
  currency: string,
  storedOnly: boolean,
): Promise<string | null> => {
  const totals = [];
  for (const member of members) {
    const price = await resolveCheckoutTotal(tx, {
      nationalityCode: member.nationalityCode,
      serviceId: member.serviceId,
      catalogCurrency: currency,
    });
    if (!price || (storedOnly && price.wasFxDerived)) return null;
    totals.push(price);
  }
  const sum = sumCheckoutTotals(totals);
  return sum === null ? null : sum.toString();
};

export const loadPublicPaymentChoices = async (
  tx: DbTransaction,
  row: TApplicationRow,
): Promise<TPublicPaymentChoice[]> => {
  const members = row.partyId
    ? await tx
        .select({
          nationalityCode: application.nationalityCode,
          serviceId: application.serviceId,
        })
        .from(application)
        .where(eq(application.partyId, row.partyId))
    : [{ nationalityCode: row.nationalityCode, serviceId: row.serviceId }];
  const visible = await loadVisibleCatalogCurrencies(tx, row.nationalityCode);
  const local = getLocalCheckoutByNationality(row.nationalityCode);
  const hasStoredLocalPrice = local
    ? await membersHaveStoredPricesInCurrency(tx, members, local.currency)
    : false;
  const choices = listApplicantPaymentChoices({
    nationalityCode: row.nationalityCode,
    visibleCurrencies: visible,
    hasStoredLocalPrice,
    preferredCurrency: row.catalogCurrency,
  });
  const localCode = local?.currency.toUpperCase() ?? "";
  const priced: TPublicPaymentChoice[] = [];
  for (const choice of choices) {
    const currencies = [];
    for (const code of choice.currencies) {
      let amountMinor: string | null = null;
      try {
        amountMinor = await quoteCurrencyMinor(tx, members, code, code === localCode);
      } catch {
        amountMinor = null;
      }
      currencies.push({ code, amountMinor });
    }
    priced.push({
      provider: choice.provider,
      isDefault: choice.isDefault,
      defaultCurrency: choice.defaultCurrency,
      currencies,
    });
  }
  return priced;
};
