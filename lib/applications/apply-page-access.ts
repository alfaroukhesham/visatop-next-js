import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { loadApplicationRowForRequest, type ApplicationRow } from "@/lib/applications/load-application-row-for-request";
import { readResumeTokensFromRequestCookies } from "@/lib/applications/resume-cookie";
import { classifyApplyPageAccess } from "@/lib/applications/resume-session-mismatch";
import { withSystemDbActor } from "@/lib/db/actor-context";
import { application } from "@/lib/db/schema";

export {
  RESUME_SESSION_MISMATCH_CODE,
  classifyApplyPageAccess,
  isResumeSessionMismatch,
  resumeSessionMismatchDetails,
} from "@/lib/applications/resume-session-mismatch";

/**
 * Existence check for the recovery gate. Reads `is_guest` only so a
 * sessionless viewer cannot receive email, nationality, payment, or document data.
 */
const probeApplicationPresence = async (
  applicationId: string,
): Promise<{ isGuest: boolean } | null> =>
  withSystemDbActor(async (tx) => {
    const rows = await tx
      .select({ isGuest: application.isGuest })
      .from(application)
      .where(eq(application.id, applicationId))
      .limit(1);
    return rows[0] ?? null;
  });

export const guestDraftExists = async (applicationId: string): Promise<boolean> => {
  const probe = await probeApplicationPresence(applicationId);
  return Boolean(probe?.isGuest);
};

export type TApplyPageAccess =
  | { kind: "granted"; row: ApplicationRow }
  | { kind: "stale_resume" }
  | { kind: "recover" }
  | { kind: "sign_in" }
  | { kind: "not_found" };

export const resolveApplyPageAccess = async (
  applicationId: string,
  cookieHeader: string | null,
): Promise<TApplyPageAccess> => {
  const row = await loadApplicationRowForRequest(applicationId, cookieHeader);
  if (row) return { kind: "granted", row };

  const probe = await probeApplicationPresence(applicationId);
  const accountApplicationExists = Boolean(probe && !probe.isGuest);
  const session = accountApplicationExists
    ? await auth.api.getSession({ headers: await headers() })
    : null;
  const kind = classifyApplyPageAccess({
    granted: false,
    guestDraftExists: Boolean(probe?.isGuest),
    accountApplicationExists,
    hasSession: Boolean(session),
    resumeCookiePresent: readResumeTokensFromRequestCookies(cookieHeader).length > 0,
  });
  if (kind === "stale_resume" || kind === "recover" || kind === "sign_in") return { kind };
  return { kind: "not_found" };
};
