export const CHECKOUT_EXIT_REASONS = ["pagehide", "route_change"] as const;
export type TCheckoutExitReason = (typeof CHECKOUT_EXIT_REASONS)[number];

export const CHECKOUT_PAYMENT_METHOD_TYPES = [
  "card",
  "link",
  "apple_pay",
  "google_pay",
  "amazon_pay",
  "paypal",
  "klarna",
] as const;
export type TCheckoutPaymentMethodType = (typeof CHECKOUT_PAYMENT_METHOD_TYPES)[number];

const EXIT_REASONS = new Set<string>(CHECKOUT_EXIT_REASONS);
const PAYMENT_METHOD_TYPES = new Set<string>(CHECKOUT_PAYMENT_METHOD_TYPES);

export const sanitizeCheckoutExitReason = (raw: unknown): TCheckoutExitReason | undefined => {
  if (typeof raw !== "string") return undefined;
  const value = raw.trim().toLowerCase();
  return EXIT_REASONS.has(value) ? (value as TCheckoutExitReason) : undefined;
};

export const sanitizeCheckoutPaymentMethodType = (
  raw: unknown,
): TCheckoutPaymentMethodType | undefined => {
  if (typeof raw !== "string") return undefined;
  const value = raw.trim().toLowerCase().replaceAll("-", "_");
  if (value === "applepay") return "apple_pay";
  if (value === "googlepay") return "google_pay";
  return PAYMENT_METHOD_TYPES.has(value) ? (value as TCheckoutPaymentMethodType) : undefined;
};

export const sanitizeCheckoutDurationSeconds = (raw: unknown): number | undefined => {
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  if (!Number.isInteger(n) || n < 0 || n > 86_400) return undefined;
  return n;
};

export const sanitizeCheckoutBoolean = (raw: unknown): boolean | undefined => {
  if (typeof raw === "boolean") return raw;
  return undefined;
};

export type TCheckoutLifecycleMetadata = {
  duration_seconds?: number;
  input_started?: boolean;
  form_completed?: boolean;
  persisted?: boolean;
  exit_reason?: TCheckoutExitReason;
  payment_method_type?: TCheckoutPaymentMethodType;
};

export const checkoutLifecycleMetadataFromFields = (input: {
  durationSeconds?: unknown;
  inputStarted?: unknown;
  formCompleted?: unknown;
  persisted?: unknown;
  exitReason?: unknown;
  paymentMethodType?: unknown;
}): TCheckoutLifecycleMetadata | null => {
  const metadata: TCheckoutLifecycleMetadata = {};
  const durationSeconds = sanitizeCheckoutDurationSeconds(input.durationSeconds);
  const inputStarted = sanitizeCheckoutBoolean(input.inputStarted);
  const formCompleted = sanitizeCheckoutBoolean(input.formCompleted);
  const persisted = sanitizeCheckoutBoolean(input.persisted);
  const exitReason = sanitizeCheckoutExitReason(input.exitReason);
  const paymentMethodType = sanitizeCheckoutPaymentMethodType(input.paymentMethodType);
  if (durationSeconds !== undefined) metadata.duration_seconds = durationSeconds;
  if (inputStarted !== undefined) metadata.input_started = inputStarted;
  if (formCompleted !== undefined) metadata.form_completed = formCompleted;
  if (persisted !== undefined) metadata.persisted = persisted;
  if (exitReason) metadata.exit_reason = exitReason;
  if (paymentMethodType) metadata.payment_method_type = paymentMethodType;
  return Object.keys(metadata).length > 0 ? metadata : null;
};
