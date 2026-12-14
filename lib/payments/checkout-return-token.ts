import { createHmac, timingSafeEqual } from "node:crypto";
import { appHref } from "@/lib/app-href";

/** Source secret. Return tokens use a derived key so they cannot verify as guest link intents. */
const SECRET_ENV = "GUEST_LINK_INTENT_SECRET";
const CHECKOUT_RETURN_KEY_LABEL = "checkout-return:v1";

export const CHECKOUT_RETURN_TOKEN_QUERY = "crt";
export const CHECKOUT_RETURN_TOKEN_HEADER = "x-checkout-return-token";
export const CHECKOUT_RETURN_TTL_SEC = 2 * 60 * 60;

type TCheckoutReturnPayload = {
  typ: "checkout_return";
  applicationId: string;
  paymentId: string;
  exp: number;
};

const checkoutReturnMacKey = (secret: string): Buffer =>
  createHmac("sha256", secret).update(CHECKOUT_RETURN_KEY_LABEL, "utf8").digest();

const intentSecret = (): string | null => {
  const secret = process.env[SECRET_ENV]?.trim();
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) return null;
  return secret;
};

export const signCheckoutReturnToken = (params: {
  applicationId: string;
  paymentId: string;
  nowSec?: number;
  secret?: string;
}): string => {
  const secret = params.secret ?? intentSecret();
  if (!secret) {
    throw new Error("GUEST_LINK_INTENT_SECRET must be set to at least 32 bytes");
  }
  const exp = (params.nowSec ?? Math.floor(Date.now() / 1000)) + CHECKOUT_RETURN_TTL_SEC;
  const payload = JSON.stringify({
    typ: "checkout_return",
    applicationId: params.applicationId,
    paymentId: params.paymentId,
    exp,
  } satisfies TCheckoutReturnPayload);
  const mac = createHmac("sha256", checkoutReturnMacKey(secret)).update(payload, "utf8").digest();
  return `${Buffer.from(payload, "utf8").toString("base64url")}.${mac.toString("base64url")}`;
};

export const verifyCheckoutReturnToken = (
  token: string,
  opts?: { nowSec?: number; secret?: string },
): { ok: true; applicationId: string; paymentId: string } | { ok: false } => {
  const secret = opts?.secret ?? intentSecret();
  if (!secret) return { ok: false };
  const parts = token.split(".");
  if (parts.length !== 2) return { ok: false };
  const [payloadPart, macPart] = parts;
  if (!payloadPart || !macPart) return { ok: false };
  let payload: string;
  try {
    payload = Buffer.from(payloadPart, "base64url").toString("utf8");
  } catch {
    return { ok: false };
  }
  const expected = createHmac("sha256", checkoutReturnMacKey(secret)).update(payload, "utf8").digest();
  let got: Buffer;
  try {
    got = Buffer.from(macPart, "base64url");
  } catch {
    return { ok: false };
  }
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return { ok: false };
  let data: TCheckoutReturnPayload;
  try {
    data = JSON.parse(payload) as TCheckoutReturnPayload;
  } catch {
    return { ok: false };
  }
  if (
    data.typ !== "checkout_return" ||
    typeof data.applicationId !== "string" ||
    typeof data.paymentId !== "string" ||
    typeof data.exp !== "number"
  ) {
    return { ok: false };
  }
  const nowSec = opts?.nowSec ?? Math.floor(Date.now() / 1000);
  if (nowSec > data.exp) return { ok: false };
  return { ok: true, applicationId: data.applicationId, paymentId: data.paymentId };
};

/** Hosted checkout return URL. Omits the token only when the signing secret is unset. */
export const fincraCheckoutReturnUrl = (applicationId: string, paymentId: string): string => {
  const path = `/apply/applications/${encodeURIComponent(applicationId)}/checkout/return`;
  if (!intentSecret()) return appHref(path);
  const token = signCheckoutReturnToken({ applicationId, paymentId });
  return appHref(`${path}?${CHECKOUT_RETURN_TOKEN_QUERY}=${encodeURIComponent(token)}`);
};

export const readCheckoutReturnToken = (req: Request): string | null => {
  const header = req.headers.get(CHECKOUT_RETURN_TOKEN_HEADER)?.trim();
  if (header) return header;
  try {
    return new URL(req.url).searchParams.get(CHECKOUT_RETURN_TOKEN_QUERY);
  } catch {
    return null;
  }
};
