export type TFincraInlineLaunchFailure = "null_widget" | "duplicate_reference" | "threw";

export type TFincraInlineLaunchClassification =
  | { ok: true }
  | { ok: false; failure: TFincraInlineLaunchFailure };

export type TFincraInlineResumeAction = "rotate" | "launch";

export type TCheckoutResumeAction = "rotate" | "reuse";

const failureText = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.message;
  if (typeof value === "object" && value !== null && "message" in value) {
    const message = (value as { message?: unknown }).message;
    return typeof message === "string" ? message : "";
  }
  return "";
};

/** Fincra's checkout API rejects a second POST for a merchant reference it already accepted. */
export const isFincraDuplicateReferenceFailure = (value: unknown): boolean => {
  const text = failureText(value);
  return /\b409\b/.test(text) || /duplicate payment reference/i.test(text);
};

/**
 * Classify one `Fincra.initialize` attempt.
 * `null` is the vendored widget's leftover `.fc--modal-content` result.
 * A thrown error or HTTP 409 (including the duplicate-reference message) is a failed launch.
 * `onFailed` is the widget's swallowed init error, including a 409 it does not rethrow.
 */
export const classifyFincraInlineLaunch = (input: {
  returned: unknown;
  thrown: unknown;
  httpStatus?: number | null;
  onFailed?: boolean;
}): TFincraInlineLaunchClassification => {
  if (
    input.httpStatus === 409 ||
    isFincraDuplicateReferenceFailure(input.thrown) ||
    isFincraDuplicateReferenceFailure(input.returned)
  ) {
    return { ok: false, failure: "duplicate_reference" };
  }
  if (input.thrown != null) return { ok: false, failure: "threw" };
  if (input.returned === null) return { ok: false, failure: "null_widget" };
  if (input.onFailed) return { ok: false, failure: "threw" };
  return { ok: true };
};

/**
 * A page that restored an open Fincra checkout must rotate to a new `-aN` reference.
 * A reference already handed to the widget in this view launches as-is (Continue after close rotates server-side).
 */
export const decideFincraInlineResume = (params: {
  restoredOpenSession: boolean;
  referenceAlreadyLaunched: boolean;
}): TFincraInlineResumeAction => {
  if (params.restoredOpenSession && !params.referenceAlreadyLaunched) return "rotate";
  return "launch";
};

/** Returning visitors reuse an open Ziina intent and rotate an open Fincra attempt. */
export const decideProviderCheckoutResume = (provider: "fincra" | "ziina"): TCheckoutResumeAction =>
  provider === "fincra" ? "rotate" : "reuse";
