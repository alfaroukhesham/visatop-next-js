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
