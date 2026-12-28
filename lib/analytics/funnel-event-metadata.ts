import type {
  TCheckoutExitReason,
  TCheckoutPaymentMethodType,
} from "@/lib/analytics/checkout-lifecycle-metadata";

export const FUNNEL_UPLOAD_REASONS = [
  "timeout",
  "cancelled",
  "network_error",
  "server_error",
  "upload_rejected",
  "file_too_large",
  "upload_failed",
  "file_type",
  "corrupt_file",
  "pdf_not_single_page",
  "rate_limited",
  "session_auth",
] as const;

export type TFunnelUploadReason = (typeof FUNNEL_UPLOAD_REASONS)[number];

export const CHECKOUT_WIDGET_PROVIDERS = ["fincra", "ziina"] as const;
export type TCheckoutWidgetProvider = (typeof CHECKOUT_WIDGET_PROVIDERS)[number];

export const CHECKOUT_WIDGET_PATHS = ["inline", "hosted"] as const;
export type TCheckoutWidgetPath = (typeof CHECKOUT_WIDGET_PATHS)[number];

export const CHECKOUT_WIDGET_IN_APP_BROWSERS = [
  "facebook",
  "instagram",
  "messenger",
  "tiktok",
  "google",
  "android_webview",
  "none",
] as const;
export type TCheckoutWidgetInApp = (typeof CHECKOUT_WIDGET_IN_APP_BROWSERS)[number];

const CHECKOUT_PROVIDERS = new Set<string>(CHECKOUT_WIDGET_PROVIDERS);
const CHECKOUT_PATHS = new Set<string>(CHECKOUT_WIDGET_PATHS);
const CHECKOUT_IN_APP = new Set<string>(CHECKOUT_WIDGET_IN_APP_BROWSERS);

export type TFunnelEventMetadata = {
  error_code?: string;
  http_status?: number;
  reason?: TFunnelUploadReason;
  provider?: TCheckoutWidgetProvider;
  in_app_browser?: TCheckoutWidgetInApp;
  checkout_path?: TCheckoutWidgetPath;
  elapsed_ms?: number;
  duration_seconds?: number;
  input_started?: boolean;
  form_completed?: boolean;
  persisted?: boolean;
  exit_reason?: TCheckoutExitReason;
  payment_method_type?: TCheckoutPaymentMethodType;
};

export const sanitizeCheckoutWidgetProvider = (raw: unknown): TCheckoutWidgetProvider | undefined => {
  if (typeof raw !== "string") return undefined;
  const value = raw.trim().toLowerCase();
  return CHECKOUT_PROVIDERS.has(value) ? (value as TCheckoutWidgetProvider) : undefined;
};

export const sanitizeCheckoutWidgetPath = (raw: unknown): TCheckoutWidgetPath | undefined => {
  if (typeof raw !== "string") return undefined;
  const value = raw.trim().toLowerCase();
  return CHECKOUT_PATHS.has(value) ? (value as TCheckoutWidgetPath) : undefined;
};

export const sanitizeCheckoutWidgetInApp = (raw: unknown): TCheckoutWidgetInApp | undefined => {
  if (typeof raw !== "string") return undefined;
  const value = raw.trim().toLowerCase();
  return CHECKOUT_IN_APP.has(value) ? (value as TCheckoutWidgetInApp) : undefined;
};

export const sanitizeCheckoutWidgetElapsedMs = (raw: unknown): number | undefined => {
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  if (!Number.isInteger(n) || n < 0 || n > 120_000) return undefined;
  return n;
};

const ERROR_CODE_RE = /^[A-Z][A-Z0-9_]{0,63}$/;
const REASONS = new Set<string>(FUNNEL_UPLOAD_REASONS);

export const sanitizeFunnelErrorCode = (raw: unknown): string | undefined => {
  if (typeof raw !== "string") return undefined;
  const value = raw.trim().toUpperCase();
  return ERROR_CODE_RE.test(value) ? value : undefined;
};

export const sanitizeFunnelHttpStatus = (raw: unknown): number | undefined => {
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  if (!Number.isInteger(n) || n < 100 || n > 599) return undefined;
  return n;
};

export const sanitizeFunnelReason = (raw: unknown): TFunnelUploadReason | undefined => {
  if (typeof raw !== "string") return undefined;
  const value = raw.trim().toLowerCase();
  if (value === "server_reject" || value === "server reject") return "upload_rejected";
  if (value === "too_large") return "file_too_large";
  if (value === "network") return "network_error";
  if (value === "server") return "server_error";
  if (value === "corrupt_image") return "corrupt_file";
  if (value === "forbidden" || value === "unauthorized") return "session_auth";
  return REASONS.has(value) ? (value as TFunnelUploadReason) : undefined;
};

export const funnelEventMetadataFromFields = (input: {
  errorCode?: unknown;
  httpStatus?: unknown;
  reason?: unknown;
  provider?: unknown;
  inAppBrowser?: unknown;
  checkoutPath?: unknown;
  elapsedMs?: unknown;
}): TFunnelEventMetadata | null => {
  const metadata: TFunnelEventMetadata = {};
  const errorCode = sanitizeFunnelErrorCode(input.errorCode);
  const httpStatus = sanitizeFunnelHttpStatus(input.httpStatus);
  const reason = sanitizeFunnelReason(input.reason);
  const provider = sanitizeCheckoutWidgetProvider(input.provider);
  const inAppBrowser = sanitizeCheckoutWidgetInApp(input.inAppBrowser);
  const checkoutPath = sanitizeCheckoutWidgetPath(input.checkoutPath);
  const elapsedMs = sanitizeCheckoutWidgetElapsedMs(input.elapsedMs);
  if (errorCode) metadata.error_code = errorCode;
  if (httpStatus !== undefined) metadata.http_status = httpStatus;
  if (reason) metadata.reason = reason;
  if (provider) metadata.provider = provider;
  if (inAppBrowser) metadata.in_app_browser = inAppBrowser;
  if (checkoutPath) metadata.checkout_path = checkoutPath;
  if (elapsedMs !== undefined) metadata.elapsed_ms = elapsedMs;
  return Object.keys(metadata).length > 0 ? metadata : null;
};
