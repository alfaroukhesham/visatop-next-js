export const RESUME_SESSION_MISMATCH_CODE = "RESUME_SESSION_MISMATCH";

export const resumeSessionMismatchDetails = { code: RESUME_SESSION_MISMATCH_CODE };

export const isResumeSessionMismatch = (
  error: { code?: string; details?: unknown } | null | undefined,
): boolean => {
  const details = error?.details;
  if (!details || typeof details !== "object") return false;
  return (details as { code?: unknown }).code === RESUME_SESSION_MISMATCH_CODE;
};

export type TApplyAccessKind = "granted" | "stale_resume" | "recover" | "sign_in" | "not_found";

/**
 * Missing session on a real application is a recovery screen, not a 404.
 * Unknown ids stay `not_found`. A present resume cookie that does not match
 * keeps the existing "latest email link" notice.
 */
export const classifyApplyPageAccess = (input: {
  granted: boolean;
  guestDraftExists: boolean;
  accountApplicationExists?: boolean;
  hasSession?: boolean;
  resumeCookiePresent?: boolean;
}): TApplyAccessKind => {
  if (input.granted) return "granted";
  if (input.guestDraftExists) {
    return input.resumeCookiePresent ? "stale_resume" : "recover";
  }
  if (input.accountApplicationExists) {
    return input.hasSession ? "recover" : "sign_in";
  }
  return "not_found";
};
