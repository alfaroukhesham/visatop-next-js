import { eq } from "drizzle-orm";
import { loadApplicationRowForRequest, type ApplicationRow } from "@/lib/applications/load-application-row-for-request";
import { withSystemDbActor } from "@/lib/db/actor-context";
import { application } from "@/lib/db/schema";

export const RESUME_SESSION_MISMATCH_CODE = "RESUME_SESSION_MISMATCH";

export const resumeSessionMismatchDetails = { code: RESUME_SESSION_MISMATCH_CODE };

export const isResumeSessionMismatch = (
  error: { code?: string; details?: unknown } | null | undefined,
): boolean => {
  const details = error?.details;
  if (!details || typeof details !== "object") return false;
  return (details as { code?: unknown }).code === RESUME_SESSION_MISMATCH_CODE;
};

export const classifyApplyPageAccess = (input: {
  granted: boolean;
  guestDraftExists: boolean;
}): "granted" | "stale_resume" | "not_found" => {
  if (input.granted) return "granted";
  if (input.guestDraftExists) return "stale_resume";
  return "not_found";
};

export const guestDraftExists = async (applicationId: string): Promise<boolean> =>
  withSystemDbActor(async (tx) => {
    const rows = await tx
      .select({ isGuest: application.isGuest })
      .from(application)
      .where(eq(application.id, applicationId))
      .limit(1);
    return Boolean(rows[0]?.isGuest);
  });

export type TApplyPageAccess =
  | { kind: "granted"; row: ApplicationRow }
  | { kind: "stale_resume" }
  | { kind: "not_found" };

export const resolveApplyPageAccess = async (
  applicationId: string,
  cookieHeader: string | null,
): Promise<TApplyPageAccess> => {
  const row = await loadApplicationRowForRequest(applicationId, cookieHeader);
  const kind = classifyApplyPageAccess({
    granted: Boolean(row),
    guestDraftExists: row ? false : await guestDraftExists(applicationId),
  });
  if (kind === "granted" && row) return { kind: "granted", row };
  if (kind === "stale_resume") return { kind: "stale_resume" };
  return { kind: "not_found" };
};
