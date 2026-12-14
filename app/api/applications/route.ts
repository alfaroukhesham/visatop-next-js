import { headers } from "next/headers";
import { after } from "next/server";
import { auth } from "@/lib/auth";
import { createDraftBodySchema, normalizeCreateDraftBody } from "@/lib/applications/create-draft-body";
import { createPartyDraft, CreatePartyDraftValidationError } from "@/lib/applications/create-party-draft";
import { toPublicApplication } from "@/lib/applications/public-application";
import { buildResumeCookieHeaders, readResumeTokensFromRequestCookies } from "@/lib/applications/resume-cookie";
import { generateResumeToken } from "@/lib/applications/resume-token";
import { parseJsonBody } from "@/lib/api/parse-json-body";
import { jsonError, jsonOk } from "@/lib/api/response";
import { isForeignKeyViolation } from "@/lib/db/pg-errors";
import { withSystemDbActor } from "@/lib/db/actor-context";
import { sendAdminStep2ServiceSelectedEmail } from "@/lib/email/send-admin-notification-emails";
import { sendApplicationDraftStartedEmail } from "@/lib/email/send-application-transactional-emails";
import { readCustomerLocaleFromCookieHeader } from "@/lib/i18n/customer-locale";
import { createCustomerT } from "@/lib/i18n/load-customer-catalog";
import { createRequestLogger } from "@/lib/logger";

const queueAdminStep2Email = (applicationId: string, requestId: string | null) => {
  after(() => {
    void sendAdminStep2ServiceSelectedEmail(applicationId, requestId).catch((err) => {
      createRequestLogger(requestId).error(
        { err, applicationId },
        "[api/applications] admin_step2_service_selected email failed",
      );
    });
  });
};

const queueApplicationDraftStartedEmail = (input: {
  primaryApplicationId: string;
  partyId: string;
  guestEmail: string;
  requestId: string | null;
  locale: string;
}) => {
  after(() => {
    void sendApplicationDraftStartedEmail(input).catch((err) => {
      createRequestLogger(input.requestId).error(
        { err, primaryApplicationId: input.primaryApplicationId, partyId: input.partyId },
        "[api/applications] application_draft_started email failed",
      );
    });
  });
};

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const hdrs = await headers();
  const requestId = hdrs.get("x-request-id");
  const [session, parsed] = await Promise.all([
    auth.api.getSession({ headers: hdrs }),
    parseJsonBody(req, createDraftBodySchema, requestId),
  ]);
  if (!parsed.ok) return parsed.response;

  const body = parsed.data;
  const { travelers } = normalizeCreateDraftBody(body);
  const isGuest = !session;
  const userId = session?.user.id ?? null;
  const bodyEmail = body.guestEmail?.trim() ? body.guestEmail.trim().toLowerCase() : null;
  const sessionEmail = session?.user.email?.trim().toLowerCase() ?? null;
  if (session && bodyEmail && bodyEmail !== sessionEmail) {
    return jsonError("VALIDATION_ERROR", "Use the email on your account.", { status: 400, requestId });
  }
  const guestEmail = session ? sessionEmail : bodyEmail;
  const resumeCookiePlains = isGuest ? readResumeTokensFromRequestCookies(hdrs.get("cookie")) : [];

  const { plainToken, hash } = isGuest ? generateResumeToken() : { plainToken: null, hash: null };

  try {
    const result = await withSystemDbActor(async (tx) =>
      createPartyDraft(tx, {
        nationalityCode: body.nationalityCode,
        catalogCurrency: body.catalogCurrency,
        guestEmail,
        travelers,
        userId,
        isGuest,
        resumeTokenHash: hash,
        resumeCookiePlains,
        travelDate: body.travelDate ?? null,
        processingSpeed: body.processingSpeed ?? null,
        processingSpeedSource: body.processingSpeedSource ?? null,
      }),
    );

    const primaryRow = result.primaryRow;
    if (result.reused) {
      createRequestLogger(requestId).info(
        { partyId: result.partyId, applicationId: result.primaryApplicationId },
        "[api/applications] reused unpaid draft",
      );
    } else {
      queueAdminStep2Email(result.primaryApplicationId, requestId);
      if (isGuest && guestEmail) {
        queueApplicationDraftStartedEmail({
          primaryApplicationId: result.primaryApplicationId,
          partyId: result.partyId,
          guestEmail,
          requestId,
          locale: readCustomerLocaleFromCookieHeader(hdrs.get("cookie")),
        });
      }
    }

    const t = createCustomerT(readCustomerLocaleFromCookieHeader(hdrs.get("cookie")));
    const applicationJson = {
      ...toPublicApplication(primaryRow, undefined, t),
      isGuest,
    };

    if (isGuest) {
      const maxAge = result.resumeMaxAgeSeconds ?? result.ttlHours * 3600;
      const cookieHeaders = buildResumeCookieHeaders(plainToken!, maxAge, {
        secure: process.env.NODE_ENV === "production",
      });
      return jsonOk(
        { application: applicationJson, partyId: result.partyId, memberIds: result.memberIds },
        {
          status: 201,
          requestId,
          headers: cookieHeaders,
        },
      );
    }

    return jsonOk(
      { application: applicationJson, partyId: result.partyId, memberIds: result.memberIds },
      { status: 201, requestId },
    );
  } catch (e) {
    if (e instanceof CreatePartyDraftValidationError) {
      return jsonError("VALIDATION_ERROR", e.message, { status: 400, requestId });
    }
    if (isForeignKeyViolation(e)) {
      return jsonError("VALIDATION_ERROR", "Invalid nationality or service.", {
        status: 400,
        requestId,
      });
    }
    throw e;
  }
}
