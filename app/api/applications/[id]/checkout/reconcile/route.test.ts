import { beforeEach, describe, expect, it, vi } from "vitest";
import { payment } from "@/lib/db/schema";
import { guestResumeTokenMatches } from "@/lib/applications/resume-token";
import { CHECKOUT_RETURN_TOKEN_HEADER, signCheckoutReturnToken } from "@/lib/payments/checkout-return-token";

const SECRET = "01234567890123456789012345678901";
const reconcileMock = vi.hoisted(() => vi.fn());

const store = {
  app: {
    id: "app_1",
    isGuest: true,
    partyId: null as string | null,
    resumeTokenHash: "a".repeat(64),
    draftExpiresAt: new Date(Date.now() + 86_400_000),
    paymentStatus: "checkout_created",
    nationalityCode: "ZA",
    catalogCurrency: "ZAR",
  },
  payApplicationId: "app_1",
};

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-request-id": "return-test" }),
}));

vi.mock("@/lib/applications/application-access", () => ({
  resolveApplicationAccess: async () => ({ ok: false, failure: { kind: "forbidden" } }),
}));

vi.mock("@/lib/db/actor-context", () => ({
  withSystemDbActor: async (fn: (tx: unknown) => Promise<unknown>) =>
    fn({
      select: () => ({
        from: (table: unknown) => ({
          where: () => ({
            limit: async () =>
              table === payment
                ? [{ id: "pay_1", applicationId: store.payApplicationId }]
                : [store.app],
          }),
        }),
      }),
      update: () => ({
        set: (values: { resumeTokenHash?: string }) => ({
          where: async () => {
            if (values.resumeTokenHash) store.app.resumeTokenHash = values.resumeTokenHash;
          },
        }),
      }),
    }),
}));

vi.mock("@/lib/payments/fincra-checkout-session", () => ({
  findOpenFincraPaymentForApplication: async () => ({ id: "pay_1" }),
}));

vi.mock("@/lib/payments/reconcile-fincra-payments", () => ({
  reconcileFincraPaymentFromReturn: (...args: unknown[]) => reconcileMock(...args),
}));

vi.mock("@/lib/payments/fincra-payment-side-effects", () => ({
  scheduleFincraPaidSideEffects: () => undefined,
}));

vi.mock("@/lib/payments/resolve-payment-provider", () => ({
  getActivePaymentProvider: () => "fincra",
}));

vi.mock("@/lib/payments/ziina-checkout-session", () => ({
  findOpenZiinaPaymentForApplication: async () => null,
}));

vi.mock("@/lib/payments/reconcile-ziina-payments", () => ({
  reconcileZiinaPaymentFromReturn: async () => ({ outcome: "skipped", ziinaStatus: null, process: null }),
}));

vi.mock("@/lib/payments/ziina-payment-side-effects", () => ({
  scheduleZiinaPaidSideEffects: () => undefined,
}));

import { POST } from "./route";

const postReturn = (token: string | null, applicationId = "app_1") => {
  const headers = new Headers();
  if (token) headers.set(CHECKOUT_RETURN_TOKEN_HEADER, token);
  return POST(new Request("http://localhost/api/applications/app_1/checkout/reconcile", { method: "POST", headers }), {
    params: Promise.resolve({ id: applicationId }),
  });
};

describe("POST checkout reconcile return token", () => {
  beforeEach(() => {
    vi.stubEnv("GUEST_LINK_INTENT_SECRET", SECRET);
    reconcileMock.mockReset();
    reconcileMock.mockResolvedValue({ outcome: "pending", fincraStatus: "pending", process: null });
    store.payApplicationId = "app_1";
    store.app.resumeTokenHash = "a".repeat(64);
    store.app.paymentStatus = "checkout_created";
  });

  it("reconciles and reissues resume access when the cookie is missing", async () => {
    const token = signCheckoutReturnToken({ applicationId: "app_1", paymentId: "pay_1", secret: SECRET });
    const res = await postReturn(token);
    expect(res.status).toBe(200);
    expect(reconcileMock).toHaveBeenCalledTimes(1);
    const cookie = res.headers.getSetCookie().find((value) => /^vt_resume=[^;]/.test(value));
    expect(cookie).toBeTruthy();
    const plain = decodeURIComponent(cookie!.split(";")[0]!.slice("vt_resume=".length));
    expect(guestResumeTokenMatches(plain, { resumeTokenHash: store.app.resumeTokenHash })).toBe(true);
    const body = (await res.json()) as { data: { application: { guestEmail?: string; applicant?: unknown } } };
    expect(body.data.application.guestEmail).toBeUndefined();
    expect(body.data.application.applicant).toBeUndefined();
  });

  it("returns 403 for an invalid, expired, or other-application token", async () => {
    const expired = signCheckoutReturnToken({
      applicationId: "app_1",
      paymentId: "pay_1",
      secret: SECRET,
      nowSec: Math.floor(Date.now() / 1000) - 3 * 60 * 60,
    });
    const otherApp = signCheckoutReturnToken({ applicationId: "app_other", paymentId: "pay_1", secret: SECRET });
    store.payApplicationId = "app_other";
    const otherPayment = signCheckoutReturnToken({ applicationId: "app_1", paymentId: "pay_1", secret: SECRET });

    for (const token of ["not-a-token", expired, otherApp, otherPayment]) {
      reconcileMock.mockClear();
      const res = await postReturn(token);
      expect(res.status).toBe(403);
      expect(reconcileMock).not.toHaveBeenCalled();
    }
  });
});
