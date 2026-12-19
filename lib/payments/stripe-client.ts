export class StripeProviderError extends Error {
  readonly httpStatus: number;

  constructor(message: string, httpStatus: number) {
    super(message);
    this.name = "StripeProviderError";
    this.httpStatus = httpStatus;
  }
}

export type TStripeEmbeddedSession = {
  id: string;
  clientSecret: string;
  status: string;
  paymentStatus: string | null;
};

const stripeForm = (fields: Record<string, string>): URLSearchParams => {
  const form = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
};

/**
 * Checkout requires `{CHECKOUT_SESSION_ID}` to stay unescaped. URLSearchParams encodes braces.
 */
export const stripeCheckoutFormBody = (fields: Record<string, string>, returnUrl: string): string => {
  const form = stripeForm(fields);
  const safeReturn = encodeURIComponent(returnUrl).replace(/%7BCHECKOUT_SESSION_ID%7D/gi, "{CHECKOUT_SESSION_ID}");
  return `${form.toString()}&return_url=${safeReturn}`;
};

const readSession = (payload: unknown): TStripeEmbeddedSession => {
  if (!payload || typeof payload !== "object") {
    throw new StripeProviderError("Stripe returned an unreadable checkout session", 502);
  }
  const rec = payload as Record<string, unknown>;
  const id = typeof rec.id === "string" ? rec.id : "";
  const clientSecret = typeof rec.client_secret === "string" ? rec.client_secret : "";
  const status = typeof rec.status === "string" ? rec.status : "";
  const paymentStatus = typeof rec.payment_status === "string" ? rec.payment_status : null;
  if (!id || (status === "open" && !clientSecret)) {
    throw new StripeProviderError("Stripe checkout session is missing an id or client secret", 502);
  }
  return { id, clientSecret, status, paymentStatus };
};

const stripeErrorMessage = async (res: Response): Promise<string> => {
  const text = await res.text();
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } };
    if (parsed.error?.message) return parsed.error.message;
  } catch {
    /* body is not JSON */
  }
  return text.slice(0, 240) || `Stripe request failed (${res.status})`;
};

export const createStripeEmbeddedCheckout = async (params: {
  secretKey: string;
  amountMinor: number;
  currency: string;
  productName: string;
  returnUrl: string;
  customerEmail?: string | null;
  metadata: Record<string, string>;
  idempotencyKey: string;
  fetchImpl?: typeof fetch;
}): Promise<TStripeEmbeddedSession> => {
  const fields: Record<string, string> = {
    mode: "payment",
    // `embedded` was removed. `elements` is the mode that can mount Express Checkout (Link) and the card form.
    ui_mode: "elements",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": params.currency.toLowerCase(),
    "line_items[0][price_data][unit_amount]": String(params.amountMinor),
    "line_items[0][price_data][product_data][name]": params.productName,
    "allowed_payment_method_types[0]": "card",
    "allowed_payment_method_types[1]": "link",
  };
  for (const [key, value] of Object.entries(params.metadata)) {
    if (value) fields[`metadata[${key}]`] = value;
  }
  const email = params.customerEmail?.trim();
  if (email) fields.customer_email = email;
  const fetchImpl = params.fetchImpl ?? fetch;
  const res = await fetchImpl("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": params.idempotencyKey,
    },
    body: stripeCheckoutFormBody(fields, params.returnUrl),
  });
  if (!res.ok) {
    throw new StripeProviderError(await stripeErrorMessage(res), res.status >= 500 ? 502 : res.status);
  }
  return readSession(await res.json());
};

export const retrieveStripeEmbeddedCheckout = async (params: {
  secretKey: string;
  sessionId: string;
  fetchImpl?: typeof fetch;
}): Promise<TStripeEmbeddedSession> => {
  const fetchImpl = params.fetchImpl ?? fetch;
  const res = await fetchImpl(
    `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(params.sessionId)}`,
    { headers: { Authorization: `Bearer ${params.secretKey}` } },
  );
  if (!res.ok) {
    throw new StripeProviderError(await stripeErrorMessage(res), res.status >= 500 ? 502 : res.status);
  }
  return readSession(await res.json());
};

export const initiateStripeRefund = async (params: {
  secretKey: string;
  paymentIntentId: string;
  fetchImpl?: typeof fetch;
}): Promise<{ refundId: string; status: string }> => {
  const fetchImpl = params.fetchImpl ?? fetch;
  const body = new URLSearchParams();
  body.set("payment_intent", params.paymentIntentId);
  const res = await fetchImpl("https://api.stripe.com/v1/refunds", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  if (!res.ok) {
    throw new StripeProviderError(await stripeErrorMessage(res), res.status >= 500 ? 502 : res.status);
  }
  const payload = (await res.json()) as { id?: string; status?: string };
  if (!payload.id) throw new StripeProviderError("Stripe refund response is missing an id", 502);
  return { refundId: payload.id, status: payload.status ?? "pending" };
};
