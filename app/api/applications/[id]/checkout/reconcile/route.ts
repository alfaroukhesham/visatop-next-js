import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { jsonError, jsonOk } from "@/lib/api/response";
import { resolveApplicationAccess } from "@/lib/applications/application-access";
import { toPublicApplication } from "@/lib/applications/public-application";
import { readCustomerLocaleFromCookieHeader } from "@/lib/i18n/customer-locale";
import { createCustomerT } from "@/lib/i18n/load-customer-catalog";
import { withSystemDbActor } from "@/lib/db/actor-context";
import { application as applicationTable } from "@/lib/db/schema";
import { getActivePaymentProvider } from "@/lib/payments/resolve-payment-provider";
import { reconcileZiinaPaymentFromReturn } from "@/lib/payments/reconcile-ziina-payments";
import { scheduleZiinaPaidSideEffects } from "@/lib/payments/ziina-payment-side-effects";
import { findOpenZiinaPaymentForApplication } from "@/lib/payments/ziina-checkout-session";
import { reconcileFincraPaymentFromReturn } from "@/lib/payments/reconcile-fincra-payments";
import { scheduleFincraPaidSideEffects } from "@/lib/payments/fincra-payment-side-effects";
import { findOpenFincraPaymentForApplication } from "@/lib/payments/fincra-checkout-session";
import { appendSetCookies, grantCheckoutReturnAccess } from "@/lib/payments/checkout-return-grant";
import { readCheckoutReturnToken } from "@/lib/payments/checkout-return-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const [hdrs, { id: applicationId }] = await Promise.all([headers(), ctx.params]);
  const requestId = hdrs.get("x-request-id");
  const t = createCustomerT(readCustomerLocaleFromCookieHeader(hdrs.get("cookie")));

  const accessRes = await resolveApplicationAccess(req, hdrs, applicationId);
  let resumeCookies: Headers | undefined;
  if (!accessRes.ok) {
    const granted = await grantCheckoutReturnAccess({
      applicationId,
      token: readCheckoutReturnToken(req),
    });
    if (!granted.ok) {
      const status = accessRes.failure.kind === "not_found" && !readCheckoutReturnToken(req) ? 404 : 403;
      return jsonError("UNAUTHORIZED", "Cannot access application", { status, requestId });
    }
    resumeCookies = granted.headers;
  }
  const finish = (response: Response) => appendSetCookies(response, resumeCookies);
  const toCustomerApplication = (
    row: typeof applicationTable.$inferSelect,
  ) =>
    resumeCookies
      ? {
          id: row.id,
          paymentStatus: row.paymentStatus,
          nationalityCode: row.nationalityCode,
          catalogCurrency: row.catalogCurrency,
          chargedAmountMajor: null,
          chargedCurrency: null,
          checkoutOffer: null,
        }
      : toPublicApplication(row, undefined, t);

  const loaded = await withSystemDbActor(async (tx) => {
    const [appRow] = await tx
      .select()
      .from(applicationTable)
      .where(eq(applicationTable.id, applicationId))
      .limit(1);
    if (!appRow) return { kind: "not_found" as const };

    if (appRow.paymentStatus === "paid") {
      return { kind: "already_paid" as const, application: appRow };
    }

    const fincraPay = await findOpenFincraPaymentForApplication(tx, applicationId);
    if (fincraPay) {
      return { kind: "fincra_open" as const, application: appRow, fincraPay };
    }

    if (getActivePaymentProvider() !== "ziina") {
      return { kind: "no_checkout" as const, application: appRow };
    }

    const ziinaPay = await findOpenZiinaPaymentForApplication(tx, applicationId);
    if (!ziinaPay) {
      return { kind: "no_checkout" as const, application: appRow };
    }

    const attempt = await reconcileZiinaPaymentFromReturn(tx, ziinaPay, requestId);
    const [updatedApp] = await tx
      .select()
      .from(applicationTable)
      .where(eq(applicationTable.id, applicationId))
      .limit(1);
    return {
      kind: "ziina_done" as const,
      application: updatedApp ?? appRow,
      attempt: { outcome: attempt.outcome, status: attempt.ziinaStatus },
      firstPaidApplicationId: attempt.process?.firstPaidApplicationId ?? null,
    };
  });

  if (loaded.kind === "not_found") {
    return finish(jsonError("NOT_FOUND", "Application not found", { status: 404, requestId }));
  }

  if (loaded.kind === "already_paid") {
    return finish(jsonOk(
      {
        reconciled: true,
        alreadyPaid: true,
        application: toCustomerApplication(loaded.application),
      },
      { requestId },
    ));
  }

  if (loaded.kind === "no_checkout") {
    return finish(jsonOk(
      {
        reconciled: false,
        reason: "no_open_checkout",
        application: toCustomerApplication(loaded.application),
      },
      { requestId },
    ));
  }

  if (loaded.kind === "fincra_open") {
    const attempt = await reconcileFincraPaymentFromReturn(loaded.fincraPay, requestId);
    const updatedApp = await withSystemDbActor(async (tx) => {
      const [app] = await tx
        .select()
        .from(applicationTable)
        .where(eq(applicationTable.id, applicationId))
        .limit(1);
      return app ?? loaded.application;
    });
    if (attempt.process?.firstPaidApplicationId) {
      scheduleFincraPaidSideEffects(attempt.process.firstPaidApplicationId, requestId);
    }
    return finish(jsonOk(
      {
        reconciled: attempt.outcome === "applied" && Boolean(attempt.process?.firstPaidApplicationId),
        attempt: {
          outcome: attempt.outcome,
          providerStatus: attempt.fincraStatus,
        },
        application: toCustomerApplication(updatedApp),
      },
      { requestId },
    ));
  }

  if (loaded.firstPaidApplicationId) {
    scheduleZiinaPaidSideEffects(loaded.firstPaidApplicationId, requestId);
  }

  return finish(jsonOk(
    {
      reconciled: loaded.attempt.outcome === "applied" && Boolean(loaded.firstPaidApplicationId),
      attempt: {
        outcome: loaded.attempt.outcome,
        providerStatus: loaded.attempt.status,
      },
      application: toCustomerApplication(loaded.application),
    },
    { requestId },
  ));
}
