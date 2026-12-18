import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/catalog/load-visible-catalog-currencies", () => ({
  loadVisibleCatalogCurrencies: vi.fn(),
}));

vi.mock("@/lib/payments/resolve-checkout-provider", () => ({
  membersHaveStoredPricesInCurrency: vi.fn(),
}));

vi.mock("@/lib/pricing/resolve-customer-catalog-price", () => ({
  resolveCheckoutTotal: vi.fn(),
}));

vi.mock("@/lib/checkout-extras/party-checkout-quote", () => ({
  applyPartyExtrasToCheckout: vi.fn(),
}));

import { loadVisibleCatalogCurrencies } from "@/lib/catalog/load-visible-catalog-currencies";
import { applyPartyExtrasToCheckout } from "@/lib/checkout-extras/party-checkout-quote";
import { loadPublicPaymentChoices } from "@/lib/payments/load-applicant-payment-choices";
import { membersHaveStoredPricesInCurrency } from "@/lib/payments/resolve-checkout-provider";
import { resolveCheckoutTotal } from "@/lib/pricing/resolve-customer-catalog-price";

const tx = {
  select: () => ({
    from: () => ({
      where: async () => [
        { id: "app_1", nationalityCode: "NG", serviceId: "svc" },
        { id: "app_2", nationalityCode: "NG", serviceId: "svc" },
      ],
    }),
  }),
};

describe("loadPublicPaymentChoices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(loadVisibleCatalogCurrencies).mockResolvedValue([
      { code: "USD", kind: "global" },
      { code: "AED", kind: "global" },
      { code: "NGN", kind: "local" },
    ] as never);
    vi.mocked(membersHaveStoredPricesInCurrency).mockResolvedValue(true);
    vi.mocked(resolveCheckoutTotal).mockImplementation(async (_tx, input) => {
      const amounts: Record<string, bigint> = { NGN: 250000n, USD: 18000n, AED: 66000n };
      return {
        displayMinor: amounts[input.catalogCurrency] ?? 0n,
        currency: input.catalogCurrency,
        wasFxDerived: false,
      } as never;
    });
    vi.mocked(applyPartyExtrasToCheckout).mockImplementation(async (_tx, input) => {
      const visa = input.members.reduce((sum, member) => sum + member.amountMinor, 0n);
      return {
        ok: true,
        totalMinor: visa + 5000n,
        breakdownJson: "{}",
        ziinaAmountMinor: visa + 5000n,
        fincraAmountMinor: visa + 5000n,
        dropped: [],
      };
    });
  });

  it("shows the amount checkout will charge, including selected extras for every traveller", async () => {
    const choices = await loadPublicPaymentChoices(tx as never, {
      id: "app_1",
      nationalityCode: "NG",
      serviceId: "svc",
      partyId: "party_1",
      catalogCurrency: "USD",
    } as never);

    const stripe = choices.find((choice) => choice.provider === "stripe");
    const ziina = choices.find((choice) => choice.provider === "ziina");
    expect(stripe?.currencies).toEqual([{ code: "NGN", amountMinor: "505000" }]);
    expect(ziina?.currencies).toEqual([
      { code: "USD", amountMinor: "41000" },
      { code: "AED", amountMinor: "137000" },
    ]);
    expect(applyPartyExtrasToCheckout).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        partyId: "party_1",
        persist: false,
        members: expect.arrayContaining([
          expect.objectContaining({ applicationId: "app_1" }),
          expect.objectContaining({ applicationId: "app_2" }),
        ]),
      }),
    );
  });
});
