import { createCustomerT } from "@/lib/i18n/load-customer-catalog";
import type { TCustomerMessageVars } from "@/lib/i18n/customer-messages";

type TTranslate = (key: string, vars?: TCustomerMessageVars) => string;

const englishT = createCustomerT("en");

export const OCR_READING_COPY = "Reading your passport…";

export const OCR_SUCCEEDED_COPY =
  "Details filled in — please check they are correct.";

export const OCR_NEEDS_REVIEW_COPY =
  "We could not read some details clearly. Review the highlighted fields.";

export const customerFacingOcrMessage = (
  status: string | null | undefined,
  t: TTranslate = englishT,
): string | null => {
  switch (status) {
    case "running":
      return t("ocr.reading");
    case "succeeded":
      return t("ocr.succeeded");
    case "needs_manual":
    case "failed":
      return t("ocr.needsReview");
    default:
      return null;
  }
};

/** Prefer this-session extract status; fall back to persisted application status. */
export const ocrStatusForDraftUi = (
  extractStatus: string | null | undefined,
  persistedStatus: string | null | undefined,
): string | null => {
  if (extractStatus) return extractStatus;
  if (!persistedStatus || persistedStatus === "not_started" || persistedStatus === "running") {
    return null;
  }
  return persistedStatus;
};

/** Passport-slot OCR notice (replaces the leftover banner above Documents). */
export const passportSlotOcrNotice = (
  status: string | null | undefined,
  extracting: boolean,
  t: TTranslate = englishT,
): string | null => {
  if (extracting) return t("ocr.reading");
  switch (status) {
    case "succeeded":
      return t("ocr.succeeded");
    case "needs_manual":
      return t("draft.actionMessages.ocrManual");
    case "failed":
      return t("draft.actionMessages.ocrFailed");
    default:
      return null;
  }
};

/** Shown when an extract failure has no customer-facing cause of its own. */
export const PASSPORT_EXTRACT_FIX_COPY =
  "We couldn't read your passport. Upload a clearer photo of the bio page.";

/** API extract messages that already name the cause (and the next step, when there is one). */
const EXTRACT_CAUSE_MESSAGES = new Set([
  "Application not found",
  "Missing resume session",
  "Too many extract requests.",
  "Upload a passport copy before extraction.",
  "Extraction is already in progress. Please wait and retry.",
  "Extraction was invalidated by a newer upload. Retry.",
]);

/** Map an extract failure onto card copy: the real cause, or a fix when the message is generic. */
export const passportExtractErrorCopy = (message: string): string => {
  const trimmed = message.trim();
  if (EXTRACT_CAUSE_MESSAGES.has(trimmed)) return trimmed;
  return PASSPORT_EXTRACT_FIX_COPY;
};

/** Reading stays neutral. A complete read is success. Missing fields stay an alert. */
export const passportOcrNoticeTone = (
  extracting: boolean,
  status: string | null | undefined,
): "status" | "success" | "alert" => {
  if (extracting) return "status";
  if (status === "succeeded") return "success";
  return "alert";
};
