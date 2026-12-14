import { createHash } from "node:crypto";
import { and, eq, isNotNull, lt, lte, or, sql } from "drizzle-orm";
import type { DbTransaction } from "@/lib/db";
import { application, applicationParty } from "@/lib/db/schema";
import { isUniqueViolation } from "@/lib/db/pg-errors";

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

export const pickReusableDraft = (
  rows: readonly TReusableDraftRow[],
  input: TDraftReuseQuery,
): TReusableDraftRow | null => {
  const email = input.email.trim().toLowerCase();
  const nationality = input.nationalityCode.trim().toUpperCase();
  if (!email || !nationality || !input.serviceId) return null;
  const cutoff = input.now.getTime() - DRAFT_REUSE_WINDOW_MS;
  const matches = rows.filter((row) => {
    if (row.paymentStatus !== "unpaid") return false;
    if ((row.guestEmail ?? "").trim().toLowerCase() !== email) return false;
    if (row.nationalityCode.trim().toUpperCase() !== nationality) return false;
    if (row.serviceId !== input.serviceId) return false;
    if (row.createdAt.getTime() < cutoff) return false;
    if (row.draftExpiresAt && row.draftExpiresAt.getTime() <= input.now.getTime()) return false;
    return true;
  });
  matches.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return matches[0] ?? null;
};

/** Holds a transaction-scoped advisory lock so concurrent creates share one draft. */
export const lockDraftReuseKey = async (tx: DbTransaction, lockKey: string): Promise<void> => {
  await tx.execute(
    sql`select pg_advisory_xact_lock(('x' || substr(${lockKey}, 1, 16))::bit(64)::bigint)`,
  );
};

export const loadDraftReuseCandidates = async (
  tx: DbTransaction,
  email: string,
): Promise<TReusableDraftRow[]> => {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return [];
  return tx
    .select({
      partyId: applicationParty.id,
      createdAt: applicationParty.createdAt,
      paymentStatus: applicationParty.paymentStatus,
      nationalityCode: applicationParty.nationalityCode,
      guestEmail: applicationParty.guestEmail,
      draftExpiresAt: applicationParty.draftExpiresAt,
      serviceId: application.serviceId,
    })
    .from(applicationParty)
    .innerJoin(
      application,
      and(eq(application.partyId, applicationParty.id), eq(application.travelerRole, "primary")),
    )
    .where(sql`lower(${applicationParty.guestEmail}) = ${normalized}`);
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
