import { createHash } from "node:crypto";
import { and, eq, inArray, isNotNull, lt, lte, or, sql } from "drizzle-orm";
import type { DbTransaction } from "@/lib/db";
import { application, applicationParty, payment } from "@/lib/db/schema";
import { isUniqueViolation } from "@/lib/db/pg-errors";
import { guestResumeTokenMatches } from "@/lib/applications/resume-token";

/** Same email, visa, and nationality within this window reuses the unpaid draft. */
export const DRAFT_REUSE_WINDOW_MS = 30 * 60 * 1000;

export type TReusableDraftRow = {
  partyId: string;
  createdAt: Date;
  paymentStatus: string;
  nationalityCode: string;
  guestEmail: string | null;
  draftExpiresAt: Date | null;
  serviceId: string;
  userId: string | null;
  resumeTokenHash: string | null;
  previousResumeTokenHash: string | null;
  previousResumeTokenExpiresAt: Date | null;
  /** Application is checkout_created or checkout_state is pending. */
  checkoutBlocked: boolean;
};

export type TDraftReuseQuery = {
  email: string;
  nationalityCode: string;
  serviceId: string;
  now: Date;
};

/** Hash only. Callers must not log the email that went into this key. */
export const draftReuseLockKey = (
  email: string,
  nationalityCode: string,
  serviceId: string,
): string =>
  createHash("sha256")
    .update(`${email.trim().toLowerCase()}\n${nationalityCode.trim().toUpperCase()}\n${serviceId}`)
    .digest("hex");

const eligibleReusableDrafts = (
  rows: readonly TReusableDraftRow[],
  input: TDraftReuseQuery,
): TReusableDraftRow[] => {
  const email = input.email.trim().toLowerCase();
  const nationality = input.nationalityCode.trim().toUpperCase();
  if (!nationality || !input.serviceId) return [];
  const cutoff = input.now.getTime() - DRAFT_REUSE_WINDOW_MS;
  const matches = rows.filter((row) => {
    if (row.paymentStatus === "checkout_created") return false;
    if (row.paymentStatus !== "unpaid") return false;
    if (row.checkoutBlocked) return false;
    if (email && (row.guestEmail ?? "").trim().toLowerCase() !== email) return false;
    if (row.nationalityCode.trim().toUpperCase() !== nationality) return false;
    if (row.serviceId !== input.serviceId) return false;
    if (row.createdAt.getTime() < cutoff) return false;
    if (row.draftExpiresAt && row.draftExpiresAt.getTime() <= input.now.getTime()) return false;
    return true;
  });
  matches.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return matches;
};

export const pickReusableDraft = (
  rows: readonly TReusableDraftRow[],
  input: TDraftReuseQuery,
): TReusableDraftRow | null => eligibleReusableDrafts(rows, input)[0] ?? null;

/** Newest eligible draft this caller may reuse. Skips rows they do not own. */
export const firstReusableDraftForCaller = (
  rows: readonly TReusableDraftRow[],
  input: TDraftReuseQuery,
  mayReuse: (row: TReusableDraftRow) => boolean,
): TReusableDraftRow | null => eligibleReusableDrafts(rows, input).find((row) => mayReuse(row)) ?? null;

/** Pending checkout, or a payment row that is still in flight. A failed payment is not in flight. */
export const checkoutBlocksReuse = (input: {
  checkoutState: string | null | undefined;
  paymentStillOpen: boolean;
}): boolean => input.checkoutState === "pending" || input.paymentStillOpen;

const checkoutInFlightExists = () => sql<boolean>`exists (
  select 1 from "application" a
  where a.party_id = ${applicationParty.id}
    and (
      a.checkout_state = 'pending'
      or exists (
        select 1 from "payment" p
        where p.application_id = a.id
          and p.status = 'checkout_created'
      )
    )
)`;

/** Guest reuse requires this draft's resume cookie. Signed-in reuse requires ownership. */
export const callerMayReuseDraft = (input: {
  row: Pick<
    TReusableDraftRow,
    "userId" | "resumeTokenHash" | "previousResumeTokenHash" | "previousResumeTokenExpiresAt"
  >;
  isGuest: boolean;
  userId: string | null;
  resumeCookiePlains: readonly string[];
  now: Date;
}): boolean => {
  if (!input.isGuest) {
    return Boolean(input.userId) && input.row.userId === input.userId;
  }
  return input.resumeCookiePlains.some((plain) =>
    guestResumeTokenMatches(plain, input.row, input.now),
  );
};

/** Same rule as `checkoutBlocksReuse`, loaded for token rotation on reuse. */
export const partyCheckoutInFlight = async (tx: DbTransaction, partyId: string): Promise<boolean> => {
  const members = await tx
    .select({ id: application.id, checkoutState: application.checkoutState })
    .from(application)
    .where(eq(application.partyId, partyId));
  if (members.length === 0) return false;
  const open = await tx
    .select({ applicationId: payment.applicationId })
    .from(payment)
    .where(
      and(
        inArray(
          payment.applicationId,
          members.map((member) => member.id),
        ),
        eq(payment.status, "checkout_created"),
      ),
    );
  const openIds = new Set(open.map((row) => row.applicationId));
  return members.some((member) =>
    checkoutBlocksReuse({
      checkoutState: member.checkoutState,
      paymentStillOpen: openIds.has(member.id),
    }),
  );
};

/** Holds a transaction-scoped advisory lock so concurrent creates share one draft. */
export const lockDraftReuseKey = async (tx: DbTransaction, lockKey: string): Promise<void> => {
  await tx.execute(
    sql`select pg_advisory_xact_lock(('x' || substr(${lockKey}, 1, 16))::bit(64)::bigint)`,
  );
};

export const loadDraftReuseCandidates = async (
  tx: DbTransaction,
  input: { email: string | null; userId: string | null },
): Promise<TReusableDraftRow[]> => {
  const normalized = input.email?.trim().toLowerCase() ?? "";
  const filters = [];
  if (normalized) filters.push(sql`lower(${applicationParty.guestEmail}) = ${normalized}`);
  if (input.userId) filters.push(eq(applicationParty.userId, input.userId));
  if (filters.length === 0) return [];
  return tx
    .select({
      partyId: applicationParty.id,
      createdAt: applicationParty.createdAt,
      paymentStatus: applicationParty.paymentStatus,
      nationalityCode: applicationParty.nationalityCode,
      guestEmail: applicationParty.guestEmail,
      draftExpiresAt: applicationParty.draftExpiresAt,
      serviceId: application.serviceId,
      userId: applicationParty.userId,
      resumeTokenHash: applicationParty.resumeTokenHash,
      previousResumeTokenHash: applicationParty.previousResumeTokenHash,
      previousResumeTokenExpiresAt: applicationParty.previousResumeTokenExpiresAt,
      checkoutBlocked: checkoutInFlightExists().as("checkout_blocked"),
    })
    .from(applicationParty)
    .innerJoin(
      application,
      and(eq(application.partyId, applicationParty.id), eq(application.travelerRole, "primary")),
    )
    .where(or(...filters));
};

/** Drop the unique key on drafts that are no longer reusable so a later start can insert. */
export const clearStaleDraftReuseKeys = async (
  tx: DbTransaction,
  lockKey: string,
  now: Date,
): Promise<void> => {
  const cutoff = new Date(now.getTime() - DRAFT_REUSE_WINDOW_MS);
  await tx
    .update(applicationParty)
    .set({ draftReuseKey: null, updatedAt: now })
    .where(
      and(
        eq(applicationParty.draftReuseKey, lockKey),
        or(
          sql`${applicationParty.paymentStatus} <> 'unpaid'`,
          lt(applicationParty.createdAt, cutoff),
          and(isNotNull(applicationParty.draftExpiresAt), lte(applicationParty.draftExpiresAt, now)),
          checkoutInFlightExists(),
        ),
      ),
    );
};

/**
 * Serialize find-or-create on `lockKey`. `runLocked` must hold the lock until
 * `fn` finishes (advisory locks do this until the transaction commits).
 */
export const reuseOrCreateDraft = async <T>(input: {
  lockKey: string | null;
  runLocked: <R>(key: string, fn: () => Promise<R>) => Promise<R>;
  find: () => Promise<T | null>;
  create: () => Promise<T>;
  /** Used when the unique key is held by a draft this caller must not reuse. */
  createUnkeyed?: () => Promise<T>;
}): Promise<{ reused: boolean; value: T }> => {
  const work = async (): Promise<{ reused: boolean; value: T }> => {
    const found = await input.find();
    if (found) return { reused: true, value: found };
    try {
      return { reused: false, value: await input.create() };
    } catch (error) {
      if (!input.lockKey || !isUniqueViolation(error)) throw error;
      const again = await input.find();
      if (again) return { reused: true, value: again };
      if (input.createUnkeyed) return { reused: false, value: await input.createUnkeyed() };
      throw error;
    }
  };
  if (!input.lockKey) return work();
  return input.runLocked(input.lockKey, work);
};

/** In-process stand-in for the advisory lock. Tests use this to race two claims. */
export const createInProcessDraftLock = () => {
  const tails = new Map<string, Promise<void>>();
  return async <R>(key: string, fn: () => Promise<R>): Promise<R> => {
    const prev = tails.get(key) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    tails.set(
      key,
      prev.then(() => gate),
    );
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  };
};
