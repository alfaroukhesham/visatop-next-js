import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  signCheckoutReturnToken,
  verifyCheckoutReturnToken,
} from "@/lib/payments/checkout-return-token";
import {
  GUEST_LINK_INTENT_TTL_SEC,
  signGuestLinkIntent,
  verifyGuestLinkIntent,
} from "./guest-link-intent";

const secret = "01234567890123456789012345678901";

describe("guest-link-intent", () => {
  it("round-trips applicationId", () => {
    const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const token = signGuestLinkIntent(id, { secret, nowSec: 1_000_000 });
    const v = verifyGuestLinkIntent(token, { secret, nowSec: 1_000_000 + 10 });
    expect(v).toEqual({ ok: true, applicationId: id });
  });

  it("rejects after exp", () => {
    const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const token = signGuestLinkIntent(id, { secret, nowSec: 1_000_000 });
    const v = verifyGuestLinkIntent(token, {
      secret,
      nowSec: 1_000_000 + GUEST_LINK_INTENT_TTL_SEC + 1,
    });
    expect(v.ok).toBe(false);
  });

  it("rejects tampered mac", () => {
    const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    let token = signGuestLinkIntent(id, { secret, nowSec: 1_000_000 });
    token = token.slice(0, -4) + "xxxx";
    expect(verifyGuestLinkIntent(token, { secret, nowSec: 1_000_000 }).ok).toBe(false);
  });

  it("rejects a checkout return token", () => {
    const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const token = signCheckoutReturnToken({
      applicationId: id,
      paymentId: "pay_1",
      secret,
      nowSec: 1_000_000,
    });
    expect(verifyGuestLinkIntent(token, { secret, nowSec: 1_000_000 }).ok).toBe(false);
  });

  it("is rejected by the checkout return verifier", () => {
    const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const token = signGuestLinkIntent(id, { secret, nowSec: 1_000_000 });
    expect(verifyCheckoutReturnToken(token, { secret, nowSec: 1_000_000 }).ok).toBe(false);
  });

  it("rejects a payload that includes paymentId", () => {
    const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const body = JSON.stringify({
      typ: "guest_link_intent",
      applicationId: id,
      paymentId: "pay_1",
      exp: 1_000_000 + GUEST_LINK_INTENT_TTL_SEC,
    });
    const mac = createHmac("sha256", secret).update(body, "utf8").digest("base64url");
    const token = `${Buffer.from(body, "utf8").toString("base64url")}.${mac}`;
    expect(verifyGuestLinkIntent(token, { secret, nowSec: 1_000_000 }).ok).toBe(false);
  });

  it("rejects a payload without typ", () => {
    const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const body = JSON.stringify({
      applicationId: id,
      exp: 1_000_000 + GUEST_LINK_INTENT_TTL_SEC,
    });
    const mac = createHmac("sha256", secret).update(body, "utf8").digest("base64url");
    const token = `${Buffer.from(body, "utf8").toString("base64url")}.${mac}`;
    expect(verifyGuestLinkIntent(token, { secret, nowSec: 1_000_000 }).ok).toBe(false);
  });
});
