import { createHmac, timingSafeEqual } from "node:crypto";
import { eq, inArray, or } from "drizzle-orm";
import {
  generateResumeToken,
  guestResumeTokenMatches,
  hashResumeToken,
} from "@/lib/applications/resume-token";
import { withSystemDbActor } from "@/lib/db/actor-context";
import { application, applicationParty } from "@/lib/db/schema";

export const RESUME_EMAIL_LINK_MAX_TTL_SEC = 48 * 3600;

export type TResumePayload = {
  partyId: string;
  primaryApplicationId: string;
  exp: number;
};

const RESUMABLE_PAYMENT_STATUSES = new Set(["unpaid", "checkout_created"]);

/** `true` when signing / verification can run (UTF-8 length ≥ 32 bytes). */
export const isResumeEmailLinkSecretConfigured = (): boolean => {
  const s = process.env.GUEST_LINK_INTENT_SECRET?.trim();
  return Boolean(s && Buffer.byteLength(s, "utf8") >= 32);
};

const requireResumeEmailLinkSecret = (): string => {
  const s = process.env.GUEST_LINK_INTENT_SECRET?.trim();
  if (!s || Buffer.byteLength(s, "utf8") < 32) {
    throw new Error("GUEST_LINK_INTENT_SECRET must be set to at least 32 bytes");
  }
  return s;
};

export const computeResumeEmailLinkExpSec = (
  draftExpiresAt: Date,
  nowSec: number = Math.floor(Date.now() / 1000),
): number => {
  const draftExpSec = Math.floor(draftExpiresAt.getTime() / 1000);
  const maxExp = nowSec + RESUME_EMAIL_LINK_MAX_TTL_SEC;
  return Math.min(maxExp, draftExpSec);
};

export const signResumeEmailLink = (
  partyId: string,
  primaryApplicationId: string,
  draftExpiresAt: Date,
  opts?: { secret?: string; nowSec?: number },
): string => {
  const secret = opts?.secret ?? requireResumeEmailLinkSecret();
  const nowSec = opts?.nowSec ?? Math.floor(Date.now() / 1000);
  const exp = computeResumeEmailLinkExpSec(draftExpiresAt, nowSec);
  const payload = JSON.stringify({ partyId, primaryApplicationId, exp } satisfies TResumePayload);
  const mac = createHmac("sha256", secret).update(payload, "utf8").digest();
  const pB64 = Buffer.from(payload, "utf8").toString("base64url");
  const mB64 = mac.toString("base64url");
  return `${pB64}.${mB64}`;
};

export const verifyResumeEmailLink = (
  token: string,
  opts?: { secret?: string; nowSec?: number; ignoreExpiry?: boolean },
): { ok: true; partyId: string; primaryApplicationId: string } | { ok: false } => {
  let secret: string;
  try {
    secret = opts?.secret ?? requireResumeEmailLinkSecret();
  } catch {
    return { ok: false };
  }
  const nowSec = opts?.nowSec ?? Math.floor(Date.now() / 1000);
  const parts = token.split(".");
  if (parts.length !== 2) return { ok: false };
  const [pB64, mB64] = parts;
  let payload: string;
  try {
    payload = Buffer.from(pB64, "base64url").toString("utf8");
  } catch {
    return { ok: false };
  }
  const expectedMac = createHmac("sha256", secret).update(payload, "utf8").digest();
  let gotMac: Buffer;
  try {
    gotMac = Buffer.from(mB64, "base64url");
  } catch {
    return { ok: false };
  }
  if (expectedMac.length !== gotMac.length || !timingSafeEqual(expectedMac, gotMac)) {
    return { ok: false };
  }
  let data: TResumePayload;
  try {
    data = JSON.parse(payload) as TResumePayload;
  } catch {
    return { ok: false };
  }
  if (
    typeof data.partyId !== "string" ||
    typeof data.primaryApplicationId !== "string" ||
    typeof data.exp !== "number"
  ) {
    return { ok: false };
  }
  if (!opts?.ignoreExpiry && nowSec > data.exp) return { ok: false };
  return { ok: true, partyId: data.partyId, primaryApplicationId: data.primaryApplicationId };
};

/** Valid signature still inside exp, expired signature, or not a resume link. */
export const classifyResumeEmailLink = (
  token: string,
  opts?: { secret?: string; nowSec?: number },
): "valid" | "stale" | "invalid" => {
  if (verifyResumeEmailLink(token, opts).ok) return "valid";
  if (verifyResumeEmailLink(token, { ...opts, ignoreExpiry: true }).ok) return "stale";
  return "invalid";
};

export type TResumePartyStamp = {
  id: string;
  createdAt: Date;
  paymentStatus: string;
  resumeTokenHash: string | null;
  previousResumeTokenHash: string | null;
  previousResumeTokenExpiresAt: Date | null;
};

const LIVE_RESUME_PAYMENT = new Set(["unpaid", "checkout_created"]);

/** True when the browser already holds a resume cookie for a newer live draft. */
export const resumeLinkSupersededByNewerSession = (input: {
  partyId: string;
  partyCreatedAt: Date;
  incomingPlains: readonly string[];
  parties: readonly TResumePartyStamp[];
  now?: Date;
}): boolean => {
  const now = input.now ?? new Date();
  for (const plain of input.incomingPlains) {
    if (!plain) continue;
    for (const other of input.parties) {
      if (other.id === input.partyId) continue;
      if (!LIVE_RESUME_PAYMENT.has(other.paymentStatus)) continue;
      if (other.createdAt.getTime() <= input.partyCreatedAt.getTime()) continue;
      if (guestResumeTokenMatches(plain, other, now)) return true;
    }
  }
  return false;
};

export const RESUME_TOKEN_GRACE_MS = 30 * 60 * 1000;

export type TConsumeResumeEmailLinkResult =
  | {
      ok: true;
      plainToken: string;
      maxAgeSeconds: number;
      primaryApplicationId: string;
      rotated: boolean;
      skipCookie?: boolean;
    }
  | { ok: false; reason?: "invalid" | "stale" | "paid" | "expired" | "missing" };

/**
 * Superseded links use the latest-email notice. Paid, expired, and missing
 * parties each stop with their own reason. Null means redeem can continue.
 */
export const resumeLinkStopReason = (input: {
  party: { paymentStatus: string; draftExpiresAt: Date | null } | null;
  linkExpired: boolean;
  superseded: boolean;
  now: Date;
}): "stale" | "paid" | "expired" | "missing" | null => {
  if (input.superseded) return "stale";
  if (!input.party) return "missing";
  if (input.party.paymentStatus === "paid") return "paid";
  const draftExpired =
    input.party.draftExpiresAt !== null && input.party.draftExpiresAt.getTime() <= input.now.getTime();
  if (input.linkExpired || draftExpired) return "expired";
  return null;
};

export type TGuestResumeRedeemPlan =
  | { action: "reuse"; plainToken: string }
  | { action: "rotate" };

const incomingResumePlains = (incomingPlain: string | readonly string[] | null | undefined): string[] => {
  if (!incomingPlain) return [];
  return typeof incomingPlain === "string" ? [incomingPlain] : [...incomingPlain];
};

export const planGuestResumeRedeem = (input: {
  incomingPlain: string | readonly string[] | null;
  currentHash: string | null;
  previousHash: string | null;
  previousExpiresAt: Date | null;
  now?: Date;
}): TGuestResumeRedeemPlan => {
  const now = input.now ?? new Date();
  const state = {
    resumeTokenHash: input.currentHash,
    previousResumeTokenHash: input.previousHash,
    previousResumeTokenExpiresAt: input.previousExpiresAt,
  };
  for (const plain of incomingResumePlains(input.incomingPlain)) {
    if (guestResumeTokenMatches(plain, state, now)) {
      return { action: "reuse", plainToken: plain };
    }
  }
  return { action: "rotate" };
};

export type TLockedGuestResumeParty = {
  id: string;
  draftExpiresAt: Date | null;
  paymentStatus: string;
  checkoutState?: string | null;
  resumeTokenHash: string | null;
  previousResumeTokenHash: string | null;
  previousResumeTokenExpiresAt: Date | null;
};

export type TRedeemLockedGuestResumePartyResult =
  | {
      ok: true;
      plainToken: string;
      maxAgeSeconds: number;
      primaryApplicationId: string;
      nextHash: string;
      previousHash: string | null;
      previousExpiresAt: Date | null;
      rotated: boolean;
      skipCookie?: boolean;
    }
  | { ok: false };

/** Pure redeem decision used by POST /api/apply/resume. GET never calls this. */
export const redeemLockedGuestResumeParty = (input: {
  party: TLockedGuestResumeParty;
  memberIds: Set<string>;
  primaryApplicationId: string;
  incomingPlain: string | readonly string[] | null;
  now?: Date;
  generateToken?: () => { plainToken: string; hash: string };
}): TRedeemLockedGuestResumePartyResult => {
  const now = input.now ?? new Date();
  if (!input.memberIds.has(input.primaryApplicationId)) return { ok: false };
  if (input.party.draftExpiresAt && input.party.draftExpiresAt < now) return { ok: false };
  if (!RESUMABLE_PAYMENT_STATUSES.has(input.party.paymentStatus)) return { ok: false };

  const maxAgeSeconds = input.party.draftExpiresAt
    ? Math.max(0, Math.floor((input.party.draftExpiresAt.getTime() - now.getTime()) / 1000))
    : RESUME_EMAIL_LINK_MAX_TTL_SEC;

  const plan = planGuestResumeRedeem({
    incomingPlain: input.incomingPlain,
    currentHash: input.party.resumeTokenHash,
    previousHash: input.party.previousResumeTokenHash,
    previousExpiresAt: input.party.previousResumeTokenExpiresAt,
    now,
  });

  if (input.party.checkoutState === "pending" && plan.action === "rotate") {
    if (!input.party.resumeTokenHash) return { ok: false };
    return {
      ok: true,
      plainToken: incomingResumePlains(input.incomingPlain)[0] ?? "",
      maxAgeSeconds,
      primaryApplicationId: input.primaryApplicationId,
      nextHash: input.party.resumeTokenHash,
      previousHash: input.party.previousResumeTokenHash,
      previousExpiresAt: input.party.previousResumeTokenExpiresAt,
      rotated: false,
      skipCookie: true,
    };
  }

  if (plan.action === "reuse") {
    if (!input.party.resumeTokenHash) return { ok: false };
    return {
      ok: true,
      plainToken: plan.plainToken,
      maxAgeSeconds,
      primaryApplicationId: input.primaryApplicationId,
      nextHash: input.party.resumeTokenHash,
      previousHash: input.party.previousResumeTokenHash,
      previousExpiresAt: input.party.previousResumeTokenExpiresAt,
      rotated: false,
    };
  }

  const { plainToken, hash } = (input.generateToken ?? generateResumeToken)();
  return {
    ok: true,
    plainToken,
    maxAgeSeconds,
    primaryApplicationId: input.primaryApplicationId,
    nextHash: hash,
    previousHash: input.party.resumeTokenHash,
    previousExpiresAt: new Date(now.getTime() + RESUME_TOKEN_GRACE_MS),
    rotated: true,
  };
};

export const consumeResumeEmailLink = async (
  signedToken: string,
  incomingPlain?: string | readonly string[] | null,
): Promise<TConsumeResumeEmailLinkResult> => {
  const classified = classifyResumeEmailLink(signedToken);
  if (classified === "invalid") return { ok: false, reason: "invalid" };
  const verified = verifyResumeEmailLink(signedToken, { ignoreExpiry: classified === "stale" });
  if (!verified.ok) return { ok: false, reason: "invalid" };
  const linkExpired = classified === "stale";

  return withSystemDbActor(async (tx) => {
    const now = new Date();
    const [party] = await tx
      .select()
      .from(applicationParty)
      .where(eq(applicationParty.id, verified.partyId))
      .for("update")
      .limit(1);

    const plains = incomingResumePlains(incomingPlain ?? null);
    let superseded = false;
    if (party && plains.length > 0) {
      const hashes = [...new Set(plains.map((plain) => hashResumeToken(plain)))];
      const others = await tx
        .select({
          id: applicationParty.id,
          createdAt: applicationParty.createdAt,
          paymentStatus: applicationParty.paymentStatus,
          resumeTokenHash: applicationParty.resumeTokenHash,
          previousResumeTokenHash: applicationParty.previousResumeTokenHash,
          previousResumeTokenExpiresAt: applicationParty.previousResumeTokenExpiresAt,
        })
        .from(applicationParty)
        .where(
          or(
            inArray(applicationParty.resumeTokenHash, hashes),
            inArray(applicationParty.previousResumeTokenHash, hashes),
          ),
        );
      if (
        resumeLinkSupersededByNewerSession({
          partyId: party.id,
          partyCreatedAt: party.createdAt,
          incomingPlains: plains,
          parties: others,
        })
      ) {
        superseded = true;
      }
    }

    const stop = resumeLinkStopReason({
      party: party
        ? { paymentStatus: party.paymentStatus, draftExpiresAt: party.draftExpiresAt }
        : null,
      linkExpired,
      superseded,
      now,
    });
    if (stop) return { ok: false, reason: stop };
    if (!party) return { ok: false, reason: "missing" };

    const members = await tx
      .select({ id: application.id, checkoutState: application.checkoutState })
      .from(application)
      .where(eq(application.partyId, party.id));
    const memberIds = new Set(members.map((m) => m.id));
    const primaryCheckoutState =
      members.find((m) => m.id === verified.primaryApplicationId)?.checkoutState ??
      members[0]?.checkoutState ??
      null;

    const redeemed = redeemLockedGuestResumeParty({
      party: { ...party, checkoutState: primaryCheckoutState },
      memberIds,
      primaryApplicationId: verified.primaryApplicationId,
      incomingPlain: incomingPlain ?? null,
    });
    if (!redeemed.ok) return { ok: false, reason: "expired" };

    if (redeemed.rotated) {
      const now = new Date();
      await tx
        .update(applicationParty)
        .set({
          resumeTokenHash: redeemed.nextHash,
          previousResumeTokenHash: redeemed.previousHash,
          previousResumeTokenExpiresAt: redeemed.previousExpiresAt,
          updatedAt: now,
        })
        .where(eq(applicationParty.id, party.id));
      await tx
        .update(application)
        .set({
          resumeTokenHash: redeemed.nextHash,
          previousResumeTokenHash: redeemed.previousHash,
          previousResumeTokenExpiresAt: redeemed.previousExpiresAt,
          updatedAt: now,
        })
        .where(eq(application.partyId, party.id));
    }

    return {
      ok: true,
      plainToken: redeemed.plainToken,
      maxAgeSeconds: redeemed.maxAgeSeconds,
      primaryApplicationId: redeemed.primaryApplicationId,
      rotated: redeemed.rotated,
      skipCookie: redeemed.skipCookie,
    };
  });
};
