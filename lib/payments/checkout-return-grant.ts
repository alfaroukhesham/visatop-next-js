import { eq } from "drizzle-orm";
import { RESUME_TOKEN_GRACE_MS } from "@/lib/applications/resume-email-link";
import { buildResumeCookieHeaders } from "@/lib/applications/resume-cookie";
import { generateResumeToken } from "@/lib/applications/resume-token";
import { withSystemDbActor } from "@/lib/db/actor-context";
import { application, applicationParty, payment } from "@/lib/db/schema";
import { verifyCheckoutReturnToken } from "@/lib/payments/checkout-return-token";

const CHECKOUT_RETURN_COOKIE_FALLBACK_SEC = 2 * 60 * 60;

export const grantCheckoutReturnAccess = async (params: {
  applicationId: string;
  token: string | null;
}): Promise<{ ok: true; headers: Headers } | { ok: false }> => {
  if (!params.token) return { ok: false };
  const verified = verifyCheckoutReturnToken(params.token);
  if (!verified.ok || verified.applicationId !== params.applicationId) return { ok: false };

  return withSystemDbActor(async (tx) => {
    const [pay] = await tx
      .select({ id: payment.id, applicationId: payment.applicationId })
      .from(payment)
      .where(eq(payment.id, verified.paymentId))
      .limit(1);
    if (!pay || pay.applicationId !== params.applicationId) return { ok: false as const };

    const [app] = await tx
      .select()
      .from(application)
      .where(eq(application.id, params.applicationId))
      .limit(1);
    if (!app) return { ok: false as const };

    if (!app.isGuest || !app.resumeTokenHash) {
      return { ok: true as const, headers: new Headers() };
    }

    const { plainToken, hash } = generateResumeToken();
    const now = new Date();
    const previousExpiresAt = new Date(now.getTime() + RESUME_TOKEN_GRACE_MS);
    const next = {
      resumeTokenHash: hash,
      previousResumeTokenHash: app.resumeTokenHash,
      previousResumeTokenExpiresAt: previousExpiresAt,
      updatedAt: now,
    };
    await tx.update(application).set(next).where(eq(application.id, app.id));
    if (app.partyId) {
      await tx.update(applicationParty).set(next).where(eq(applicationParty.id, app.partyId));
      await tx.update(application).set(next).where(eq(application.partyId, app.partyId));
    }

    const maxAge = app.draftExpiresAt
      ? Math.max(0, Math.floor((app.draftExpiresAt.getTime() - now.getTime()) / 1000))
      : CHECKOUT_RETURN_COOKIE_FALLBACK_SEC;
    return {
      ok: true as const,
      headers: buildResumeCookieHeaders(plainToken, maxAge > 0 ? maxAge : CHECKOUT_RETURN_COOKIE_FALLBACK_SEC),
    };
  });
};

export const appendSetCookies = (response: Response, extra: Headers | undefined): Response => {
  if (!extra) return response;
  for (const cookie of extra.getSetCookie()) {
    response.headers.append("set-cookie", cookie);
  }
  return response;
};
