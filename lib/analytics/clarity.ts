/**
 * Client helper for Microsoft Clarity custom ids and tags.
 *
 * Sends only an application id plus coarse, non-identifying tags.
 * Never pass email, name, phone, passport, or other personal data.
 *
 * Cookie consent: `clarity('consent')` grants Clarity cookies. This app's only
 * consent signal is Google Consent Mode, which defaults analytics storage to
 * denied in EEA/UK/CH and never updates that grant. Calling `clarity('consent')`
 * would record a grant that the visitor did not give, so this helper does not.
 */

export type TClarityPaymentTag = "paid" | "unpaid";

export type TClarityApplicationContext = {
  applicationId: string;
  paymentStatus?: string | null;
  nationalityCode?: string | null;
  currency?: string | null;
};

type TClarityCommand = (...args: unknown[]) => void;

const APPLICATION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const COUNTRY_CODE_PATTERN = /^[A-Z]{2,3}$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const CLARITY_PROJECT_ID_PATTERN = /^[A-Za-z0-9]+$/;

/** Recordings list. Microsoft docs describe UI filters, not a query-string deep link. */
export const CLARITY_RECORDINGS_PATH = "impressions";

export const readClarity = (): TClarityCommand | null => {
  if (typeof window === "undefined") return null;
  const clarity = (window as Window & { clarity?: unknown }).clarity;
  return typeof clarity === "function" ? (clarity as TClarityCommand) : null;
};

export const toClarityPaymentTag = (status: string | null | undefined): TClarityPaymentTag | null => {
  if (status == null) return null;
  const trimmed = status.trim();
  if (!trimmed) return null;
  return trimmed.toLowerCase() === "paid" ? "paid" : "unpaid";
};

const countryCode = (value: string | null | undefined): string | null => {
  const code = value?.trim().toUpperCase() ?? "";
  return COUNTRY_CODE_PATTERN.test(code) ? code : null;
};

const currencyCode = (value: string | null | undefined): string | null => {
  const code = value?.trim().toUpperCase() ?? "";
  return CURRENCY_PATTERN.test(code) ? code : null;
};

/** Stable key for the tags this context would send. Null when the id is not sent. */
export const clarityApplicationPayloadKey = (context: TClarityApplicationContext): string | null => {
  const applicationId = context.applicationId.trim();
  if (!APPLICATION_ID_PATTERN.test(applicationId)) return null;
  const paymentStatus = toClarityPaymentTag(context.paymentStatus) ?? "";
  const nationality = countryCode(context.nationalityCode) ?? "";
  const currency = currencyCode(context.currency) ?? "";
  return `${applicationId}|${paymentStatus}|${nationality}|${currency}`;
};

/**
 * Identify the session by application id and set non-PII tags.
 * No-op when `window.clarity` is missing or the id is not an application id.
 */
export const tagClarityApplication = (context: TClarityApplicationContext): void => {
  const clarity = readClarity();
  if (!clarity) return;

  const applicationId = context.applicationId.trim();
  if (!APPLICATION_ID_PATTERN.test(applicationId)) return;

  clarity("identify", applicationId);
  clarity("set", "application_id", applicationId);

  const paymentStatus = toClarityPaymentTag(context.paymentStatus);
  if (paymentStatus) {
    clarity("set", "payment_status", paymentStatus);
  }

  const nationality = countryCode(context.nationalityCode);
  if (nationality) {
    clarity("set", "nationality", nationality);
  }

  const currency = currencyCode(context.currency);
  if (currency) {
    clarity("set", "currency", currency);
  }
};

/** Recordings page for a project. Does not append an undocumented filter query. */
export const buildClarityRecordingsUrl = (projectId: string): string | null => {
  const trimmed = projectId.trim();
  if (!CLARITY_PROJECT_ID_PATTERN.test(trimmed)) return null;
  return `https://clarity.microsoft.com/projects/view/${encodeURIComponent(trimmed)}/${CLARITY_RECORDINGS_PATH}`;
};
