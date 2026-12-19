export const RESUME_SESSION_MISMATCH_CODE = "RESUME_SESSION_MISMATCH";

export const resumeSessionMismatchDetails = { code: RESUME_SESSION_MISMATCH_CODE };

export const isResumeSessionMismatch = (
  error: { code?: string; details?: unknown } | null | undefined,
): boolean => {
  const details = error?.details;
  if (!details || typeof details !== "object") return false;
  return (details as { code?: unknown }).code === RESUME_SESSION_MISMATCH_CODE;
};

export type TApplyAccessKind = "granted" | "recover";

/**
 * Anyone who is not granted the row gets the same recovery screen.
 * The result does not say whether an id exists or whether it is a guest draft.
 */
export const classifyApplyPageAccess = (input: { granted: boolean }): TApplyAccessKind =>
  input.granted ? "granted" : "recover";
