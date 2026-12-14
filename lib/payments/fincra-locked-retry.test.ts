import { beforeEach, describe, expect, it, vi } from "vitest";

const { fakeTx, payRow } = vi.hoisted(() => {
  const payRow = {
    id: "pay_1",
    applicationId: "app_1",
    provider: "fincra",
    status: "checkout_created",
    amount: BigInt(1_000_000),
    currency: "NGN",
    providerOperationId: "pay_1-a1",
    providerCheckoutId: null,
    createdAt: new Date("2026-11-05T10:00:00.000Z"),
  };
  const fakeTx = {
    update: () => ({
      set: (set: Record<string, unknown>) => ({
        where: () => ({
          returning: async () => [{ ...payRow, ...set }],
          then: (resolve: (v: unknown) => unknown) => Promise.resolve(resolve([])),
        }),
      }),
    }),
    insert: () => ({
      values: () => ({ onConflictDoNothing: async () => undefined }),
    }),
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [
            {
              id: "app_1",
              serviceId: "svc",
              isGuest: true,
              partyId: null,
              userId: null,
              fullName: "Ada",
              phone: null,
            },
          ],
        }),
      }),
    }),
  };
  return { fakeTx, payRow };
});

vi.mock("@/lib/db/actor-context", () => ({
  withSystemDbActor: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(fakeTx)),
}));

vi.mock("@/lib/payments/fincra-attempt-store", () => ({
  listStoredFincraAttemptReferences: vi.fn(async () => ["pay_1-a1"]),
  listFincraMerchantReferencesForPayment: vi.fn(() => ["pay_1-a1"]),
  recordFincraAttemptReference: vi.fn(async () => undefined),
}));

vi.mock("@/lib/payments/fincra-attempt-verify", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./fincra-attempt-verify")>();
  return {
    ...actual,
    verifyFincraMerchantReferences: vi.fn(),
  };
});

vi.mock("@/lib/payments/process-fincra-payment", () => ({
  processFincraVerifiedPaymentInTransaction: vi.fn(),
}));

vi.mock("@/lib/payments/meta-capi", () => ({
  persistMetaCapiAttribution: vi.fn(async () => undefined),
}));

vi.mock("@/lib/payments/fincra-payment-side-effects", () => ({
  scheduleFincraPaidSideEffects: vi.fn(),
}));

vi.mock("@/lib/email/resolve-applicant-email", () => ({
  resolveApplicantEmailTx: async () => "ada@mail.com",
}));

vi.mock("@/lib/payments/resolve-payment-provider", () => ({
  getFincraServerConfig: () => ({
    publicKey: "pk_test",
    feeBearer: "business",
    apiBaseUrl: "https://sandboxapi.fincra.com",
    secretKey: "sk_test",
    businessId: "biz",
    webhookSecret: "whsec",
  }),
}));

vi.mock("@/lib/payments/fincra-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./fincra-client")>();
  return {
    ...actual,
    createFincraCheckout: vi.fn(),
  };
});

import { verifyFincraMerchantReferences } from "@/lib/payments/fincra-attempt-verify";
import { createFincraCheckout, FincraProviderError } from "@/lib/payments/fincra-client";
import { processFincraVerifiedPaymentInTransaction } from "@/lib/payments/process-fincra-payment";
import { completeFincraLockedCheckoutRetry } from "@/lib/payments/fincra-checkout-session";
import type { FincraVerifiedPayment } from "@/lib/payments/fincra-client";

const verified = (status: string): FincraVerifiedPayment => ({
  id: "1",
  status,
  currency: "NGN",
  amountMinor: BigInt(1_000_000),
  amountReceivedMinor: BigInt(1_000_000),
  amountExpectedMinor: BigInt(1_000_000),
  amountToSettleMinor: BigInt(999_699),
  varianceType: null,
  message: null,
  merchantReference: "pay_1-a1",
  reference: "fcr-p-abc",
  feeMinor: BigInt(301),
  raw: {},
});

const notFound = {
  merchantReference: "pay_1-a1",
  kind: "not_found" as const,
};

const freshPayRow = {
  ...payRow,
  createdAt: new Date(),
};

describe("completeFincraLockedCheckoutRetry", () => {
  beforeEach(() => {
    vi.mocked(verifyFincraMerchantReferences).mockReset();
    vi.mocked(processFincraVerifiedPaymentInTransaction).mockReset();
    vi.mocked(createFincraCheckout).mockReset();
  });

  it("processes a paid prior reference instead of minting a new checkout", async () => {
    vi.mocked(verifyFincraMerchantReferences).mockResolvedValue([
      {
        merchantReference: "pay_1-a1",
        kind: "verified",
        verified: verified("success"),
        decision: {
          kind: "paid",
          amountReceivedMinor: BigInt(1_000_000),
          varianceType: "exact",
          feeMinor: BigInt(301),
        },
      },
    ]);
    vi.mocked(processFincraVerifiedPaymentInTransaction).mockResolvedValue({
      outcome: "applied",
      firstPaidApplicationId: "app_1",
      paymentId: "pay_1",
    });

    const result = await completeFincraLockedCheckoutRetry({
      retry: { kind: "fincra_locked_retry", action: "rotate", payRow: payRow as never, memberIds: ["app_1"] },
      requestId: "req_1",
      capiAttribution: {},
    });
    expect(result.kind).toBe("response");
    if (result.kind !== "response") return;
    const body = await result.response.json();
    expect(body.data).toEqual({ provider: "fincra", mode: "paid" });
    expect(processFincraVerifiedPaymentInTransaction).toHaveBeenCalledTimes(1);
  });

  it("rotates to a new reference when the current attempt is still pending", async () => {
    vi.mocked(verifyFincraMerchantReferences).mockResolvedValue([
      {
        merchantReference: "pay_1-a1",
        kind: "verified",
        verified: verified("pending"),
        decision: { kind: "pending", reason: "status:pending" },
      },
    ]);

    const result = await completeFincraLockedCheckoutRetry({
      retry: { kind: "fincra_locked_retry", action: "rotate", payRow: payRow as never, memberIds: ["app_1"] },
      requestId: "req_1",
      capiAttribution: {},
    });
    expect(result.kind).toBe("response");
    if (result.kind !== "response") return;
    const body = await result.response.json();
    expect(body.data.reference).toBe("pay_1-a2");
    expect(processFincraVerifiedPaymentInTransaction).not.toHaveBeenCalled();
  });

  it("provisions one hosted checkout on the open reference when Fincra has no charge yet", async () => {
    vi.mocked(verifyFincraMerchantReferences).mockResolvedValue([notFound]);
    vi.mocked(createFincraCheckout).mockResolvedValue({
      link: "https://checkout.fincra.com/pay/fcr-p-new",
      payCode: "fcr-p-new",
      reference: "pay_1-a1",
    });

    const result = await completeFincraLockedCheckoutRetry({
      retry: { kind: "fincra_locked_retry", action: "provision", payRow: freshPayRow as never, memberIds: ["app_1"] },
      requestId: "req_1",
      capiAttribution: {},
    });
    expect(result.kind).toBe("response");
    if (result.kind !== "response") return;
    const body = await result.response.json();
    expect(body.data).toEqual({
      provider: "fincra",
      mode: "hosted",
      redirectUrl: "https://checkout.fincra.com/pay/fcr-p-new",
    });
    expect(createFincraCheckout).toHaveBeenCalledTimes(1);
    expect(vi.mocked(createFincraCheckout).mock.calls[0]?.[0]).toMatchObject({
      reference: "pay_1-a1",
      currency: "NGN",
    });
  });

  it("reuses the existing hosted link and does not create another session", async () => {
    vi.mocked(verifyFincraMerchantReferences).mockResolvedValue([notFound]);

    const result = await completeFincraLockedCheckoutRetry({
      retry: {
        kind: "fincra_locked_retry",
        action: "reuse",
        payRow: { ...freshPayRow, providerCheckoutId: "fcr-p-kept" } as never,
        memberIds: ["app_1"],
      },
      requestId: "req_1",
      capiAttribution: {},
    });
    expect(result.kind).toBe("response");
    if (result.kind !== "response") return;
    const body = await result.response.json();
    expect(body.data).toEqual({
      provider: "fincra",
      mode: "hosted",
      redirectUrl: "https://checkout.fincra.com/pay/fcr-p-kept",
    });
    expect(createFincraCheckout).not.toHaveBeenCalled();
  });

  it("replaces a duplicate reference on the same payment instead of opening a second one", async () => {
    vi.mocked(verifyFincraMerchantReferences).mockResolvedValue([notFound]);
    vi.mocked(createFincraCheckout).mockImplementation(async (params) => {
      if (params.reference === "pay_1-a1") {
        throw new FincraProviderError("duplicate payment reference", 409, "duplicate payment reference");
      }
      return {
        link: "https://checkout.fincra.com/pay/fcr-p-next",
        payCode: "fcr-p-next",
        reference: params.reference,
      };
    });

    const result = await completeFincraLockedCheckoutRetry({
      retry: { kind: "fincra_locked_retry", action: "provision", payRow: freshPayRow as never, memberIds: ["app_1"] },
      requestId: "req_1",
      capiAttribution: {},
    });
    expect(result.kind).toBe("response");
    if (result.kind !== "response") return;
    const body = await result.response.json();
    expect(body.data.redirectUrl).toBe("https://checkout.fincra.com/pay/fcr-p-next");
    expect(createFincraCheckout).toHaveBeenCalledTimes(2);
    expect(vi.mocked(createFincraCheckout).mock.calls[1]?.[0]).toMatchObject({ reference: "pay_1-a2" });
  });
});
