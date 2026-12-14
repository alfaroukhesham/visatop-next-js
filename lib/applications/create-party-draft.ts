import type { DbTransaction } from "@/lib/db";
import { application, applicationExtraSelection, applicationParty } from "@/lib/db/schema";
import type { TApplyConfig } from "@/lib/apply/apply-config";
import { getApplyConfigFromTx } from "@/lib/apply/apply-config-from-tx";
import { listPublicServicesForNationality } from "@/lib/catalog/queries";
import type { TTravelerKind } from "@/lib/catalog/guided-choice";
import { computeDraftExpiresAt, getDraftTtlHoursFromTx } from "@/lib/applications/draft-ttl";
import type { CreateDraftTraveler } from "@/lib/applications/create-draft-body";
import { loadVisibleCatalogCurrencies } from "@/lib/catalog/load-visible-catalog-currencies";
import {
  assertSelectedCatalogCurrency,
  type TVisibleCatalogCurrency,
} from "@/lib/catalog/local-currency";
import { APPLY_FUNNEL_EVENTS } from "@/lib/analytics/apply-funnel";
import { serverFunnelEventId } from "@/lib/analytics/funnel-event-names";
import { recordFunnelEvent } from "@/lib/analytics/record-funnel-event";
import {
  travelDateErrorMessage,
  travelDateWindow,
  validateTravelDate,
} from "@/lib/checkout-extras/dubai-calendar";
import { getTravelDateSettingsFromTx } from "@/lib/checkout-extras/travel-date-settings";
import { loadCheckoutExtraCatalog } from "@/lib/checkout-extras/party-checkout-quote";
import { availabilityForCurrency } from "@/lib/pricing/resolve-checkout-extras";
import { resolveDraftProcessingSpeed } from "@/lib/checkout-extras/trip-rules";
import { RESUME_TOKEN_GRACE_MS } from "@/lib/applications/resume-email-link";
import {
  callerMayReuseDraft,
  clearStaleDraftReuseKeys,
  draftReuseLockKey,
  loadDraftReuseCandidates,
  lockDraftReuseKey,
  pickReusableDraft,
  reuseOrCreateDraft,
} from "@/lib/applications/reuse-unpaid-draft";
import { and, asc, eq, inArray, sql } from "drizzle-orm";

export type TCatalogServiceRow = { id: string; travelerKind: TTravelerKind };

export type TCreateTravelersAssertion =
  | { ok: true }
  | { ok: false; message: string };

/**
 * Validate the requested travelers against apply-config and the priced catalog
 * for this nationality. Pure — takes pre-loaded rows so tests need no DB.
 */
export const assertCreateTravelers = (
  travelers: CreateDraftTraveler[],
  applyConfig: Pick<TApplyConfig, "partyEnabled" | "partyMaxTravelers">,
  catalogRows: TCatalogServiceRow[],
): TCreateTravelersAssertion => {
  if (travelers.length < 1) return { ok: false, message: "Choose a service." };
  if (!applyConfig.partyEnabled && travelers.length > 1) {
    return { ok: false, message: "This checkout is for one traveller only." };
  }
  if (travelers.length > applyConfig.partyMaxTravelers) {
    return {
      ok: false,
      message: `Maximum ${applyConfig.partyMaxTravelers} travellers per checkout.`,
    };
  }
  const byId = new Map(catalogRows.map((r) => [r.id, r]));
  for (const t of travelers) {
    const row = byId.get(t.serviceId);
    if (!row) return { ok: false, message: "Invalid nationality or service." };
    if (row.travelerKind !== t.kind) {
      return { ok: false, message: "Invalid nationality or service." };
    }
  }
  return { ok: true };
}

export type TReusedMemberPlan = {
  updates: { id: string; serviceId: string; kind: string; index: number }[];
  inserts: { serviceId: string; kind: string; index: number }[];
  deleteIds: string[];
};

/** Replace party members so a reused draft is priced as the new request. */
export const planReusedDraftMembers = (
  existing: readonly { id: string; travelerIndex: number }[],
  travelers: readonly { serviceId: string; kind: string }[],
): TReusedMemberPlan => {
  const ordered = [...existing].sort((a, b) => a.travelerIndex - b.travelerIndex);
  const updates: TReusedMemberPlan["updates"] = [];
  const inserts: TReusedMemberPlan["inserts"] = [];
  for (let index = 0; index < travelers.length; index += 1) {
    const traveler = travelers[index];
    const current = ordered[index];
    if (!traveler) continue;
    if (current) {
      updates.push({ id: current.id, serviceId: traveler.serviceId, kind: traveler.kind, index });
    } else {
      inserts.push({ serviceId: traveler.serviceId, kind: traveler.kind, index });
    }
  }
  return {
    updates,
    inserts,
    deleteIds: ordered.slice(travelers.length).map((member) => member.id),
  };
};

export const assertDraftCatalogCurrency = (
  catalogCurrency: string,
  visible: TVisibleCatalogCurrency[],
  catalogRows: Array<{ id: string; displayPriceMinor: string | null }>,
  travelers: CreateDraftTraveler[],
): TCreateTravelersAssertion => {
  const byId = new Map(catalogRows.map((r) => [r.id, r]));
  const hasStoredPrice = travelers.every((t) => {
    const row = byId.get(t.serviceId);
    return Boolean(row?.displayPriceMinor);
  });
  const selected = assertSelectedCatalogCurrency({
    selected: catalogCurrency,
    visible,
    hasStoredPrice,
  });
  if (selected.ok) return { ok: true };
  if (selected.reason === "missing_stored_price") {
    return { ok: false, message: "Pricing unavailable for this nationality/service/currency combination." };
  }
  return { ok: false, message: "This currency is not available for the selected nationality." };
};

export type TCreatePartyDraftParams = {
  nationalityCode: string;
  catalogCurrency: string;
  guestEmail: string | null;
  travelers: CreateDraftTraveler[];
  userId: string | null;
  isGuest: boolean;
  resumeTokenHash: string | null;
  /** Plain resume cookies on this request. Reuse requires one that matches the draft. */
  resumeCookiePlains?: readonly string[];
  travelDate?: string | null;
  processingSpeed?: "standard" | "fast_track" | null;
  processingSpeedSource?: "system" | "customer" | null;
};

export type TCreatePartyDraftResult = {
  partyId: string;
  primaryApplicationId: string;
  memberIds: string[];
  primaryRow: typeof application.$inferSelect;
  ttlHours: number;
  /** Seconds the guest resume cookie should live. Remaining draft TTL when reused. */
  resumeMaxAgeSeconds: number;
  /** True when an unpaid draft for this email, visa, and nationality was reused. */
  reused: boolean;
};

/**
 * Create a draft party + its applications in one transaction. Must run inside
 * `withSystemDbActor` (application_party has no client INSERT policy).
 */
export const createPartyDraft = async (
  tx: DbTransaction,
  params: TCreatePartyDraftParams,
): Promise<TCreatePartyDraftResult> => {
  const now = new Date();
  const [applyConfig, ttlHours] = await Promise.all([
    getApplyConfigFromTx(tx),
    getDraftTtlHoursFromTx(tx),
  ]);
  const [catalogRows, visible] = await Promise.all([
    listPublicServicesForNationality(tx, params.nationalityCode, params.catalogCurrency),
    loadVisibleCatalogCurrencies(tx, params.nationalityCode),
  ]);
  const assertion = assertCreateTravelers(params.travelers, applyConfig, catalogRows);
  if (!assertion.ok) {
    throw new CreatePartyDraftValidationError(assertion.message);
  }
  const currencyAssertion = assertDraftCatalogCurrency(
    params.catalogCurrency,
    visible,
    catalogRows,
    params.travelers,
  );
  if (!currencyAssertion.ok) {
    throw new CreatePartyDraftValidationError(currencyAssertion.message);
  }

  const settings = await getTravelDateSettingsFromTx(tx);
  const catalog = await loadCheckoutExtraCatalog(tx);
  const fastTrack = catalog.find((extra) => extra.key === "fast_track");
  const fastTrackAvailable = fastTrack
    ? availabilityForCurrency(fastTrack, params.catalogCurrency).available
    : false;
  let travelDate: string | null = null;
  if (params.travelDate) {
    const { todayUae, maxTravelDate } = travelDateWindow(now, settings.travelDateMaxDaysAhead);
    const validated = validateTravelDate(params.travelDate, {
      required: false,
      todayUae,
      maxTravelDate,
    });
    if (!validated.ok) {
      throw new CreatePartyDraftValidationError(travelDateErrorMessage(validated.code, maxTravelDate));
    }
    travelDate = validated.date;
  }
  const speed = resolveDraftProcessingSpeed({
    requestedSpeed: params.processingSpeed ?? null,
    requestedSource: params.processingSpeedSource ?? null,
    fastTrackAvailable,
  });
  const processingSpeed = speed.processingSpeed;
  const processingSpeedSource = speed.processingSpeedSource;
  const fastTrackExtraId = fastTrack?.id ?? null;

  const draftExpiresAt = computeDraftExpiresAt(now, ttlHours);
  const email = params.guestEmail?.trim() ? params.guestEmail.trim().toLowerCase() : null;
  const visaServiceId = params.travelers[0]?.serviceId ?? "";
  const reuseIdentity = email ?? params.userId;
  const lockKey =
    reuseIdentity && visaServiceId
      ? draftReuseLockKey(reuseIdentity, params.nationalityCode, visaServiceId)
      : null;

  const loadReused = async (partyId: string): Promise<TCreatePartyDraftResult> => {
    const [party] = await tx
      .select()
      .from(applicationParty)
      .where(eq(applicationParty.id, partyId))
      .limit(1);
    if (!party) throw new Error("Failed to load reusable draft");
    const existingMembers = await tx
      .select()
      .from(application)
      .where(eq(application.partyId, partyId))
      .orderBy(asc(application.travelerIndex));
    const checkoutBlocked = existingMembers.some(
      (member) => member.paymentStatus === "checkout_created" || member.checkoutState === "pending",
    );
    const rotate =
      !checkoutBlocked &&
      Boolean(params.resumeTokenHash) &&
      params.resumeTokenHash !== party.resumeTokenHash;
    const previousExpiresAt = rotate ? new Date(now.getTime() + RESUME_TOKEN_GRACE_MS) : null;
    if (!checkoutBlocked) {
      await tx
        .update(applicationParty)
        .set({
          catalogCurrency: params.catalogCurrency,
          travelDate,
          processingSpeed,
          processingSpeedSource,
          ...(rotate
            ? {
                resumeTokenHash: params.resumeTokenHash,
                previousResumeTokenHash: party.resumeTokenHash,
                previousResumeTokenExpiresAt: previousExpiresAt,
              }
            : {}),
          updatedAt: now,
        })
        .where(eq(applicationParty.id, partyId));
      const plan = planReusedDraftMembers(existingMembers, params.travelers);
      for (const update of plan.updates) {
        await tx
          .update(application)
          .set({
            serviceId: update.serviceId,
            travelerKind: update.kind,
            travelerRole: update.index === 0 ? "primary" : "additional",
            travelerIndex: update.index,
            catalogCurrency: params.catalogCurrency,
            updatedAt: now,
          })
          .where(eq(application.id, update.id));
      }
      if (plan.inserts.length > 0) {
        await tx.insert(application).values(
          plan.inserts.map((traveler) => ({
            userId: params.userId,
            isGuest: params.isGuest,
            guestEmail: email,
            nationalityCode: params.nationalityCode,
            serviceId: traveler.serviceId,
            catalogCurrency: params.catalogCurrency,
            partyId,
            travelerRole: traveler.index === 0 ? "primary" : "additional",
            travelerKind: traveler.kind,
            travelerIndex: traveler.index,
            applicationStatus: "draft",
            paymentStatus: "unpaid",
            fulfillmentStatus: "not_started",
            draftExpiresAt: party.draftExpiresAt,
            resumeTokenHash: rotate ? params.resumeTokenHash : party.resumeTokenHash,
          })),
        );
      }
      if (plan.deleteIds.length > 0) {
        await tx.delete(application).where(inArray(application.id, plan.deleteIds));
      }
      if (rotate) {
        await tx
          .update(application)
          .set({
            resumeTokenHash: params.resumeTokenHash,
            previousResumeTokenHash: party.resumeTokenHash,
            previousResumeTokenExpiresAt: previousExpiresAt,
            updatedAt: now,
          })
          .where(eq(application.partyId, partyId));
      }
      if (fastTrackExtraId && processingSpeed) {
        const kept = await tx
          .select({ id: application.id })
          .from(application)
          .where(eq(application.partyId, partyId));
        await tx
          .delete(applicationExtraSelection)
          .where(
            and(
              inArray(
                applicationExtraSelection.applicationId,
                kept.map((member) => member.id),
              ),
              eq(applicationExtraSelection.extraId, fastTrackExtraId),
            ),
          );
        if (kept.length > 0) {
          await tx.insert(applicationExtraSelection).values(
            kept.map((member) => ({
              applicationId: member.id,
              extraId: fastTrackExtraId,
              selected: processingSpeed === "fast_track",
            })),
          );
        }
      }
    }
    const members = await tx
      .select()
      .from(application)
      .where(eq(application.partyId, partyId))
      .orderBy(asc(application.travelerIndex));
    const primary = members.find((member) => member.travelerRole === "primary") ?? members[0];
    if (!primary) throw new Error("Failed to load reusable draft");
    if (params.resumeTokenHash && !checkoutBlocked) primary.resumeTokenHash = params.resumeTokenHash;
    const resumeMaxAgeSeconds = party.draftExpiresAt
      ? Math.max(0, Math.floor((party.draftExpiresAt.getTime() - now.getTime()) / 1000))
      : ttlHours * 3600;
    return {
      partyId,
      primaryApplicationId: primary.id,
      memberIds: members.map((member) => member.id),
      primaryRow: primary,
      ttlHours,
      resumeMaxAgeSeconds,
      reused: true,
    };
  };

  const insertDraft = async (reuseKey: string | null): Promise<string> => {
      await tx.execute(sql`SAVEPOINT draft_reuse_insert`);
      try {
        if (reuseKey) await clearStaleDraftReuseKeys(tx, reuseKey, now);
        const party = await tx
          .insert(applicationParty)
          .values({
            userId: params.userId,
            isGuest: params.isGuest,
            guestEmail: email,
            nationalityCode: params.nationalityCode,
            catalogCurrency: params.catalogCurrency,
            resumeTokenHash: params.resumeTokenHash,
            draftExpiresAt,
            paymentStatus: "unpaid",
            travelDate,
            processingSpeed,
            processingSpeedSource,
            draftReuseKey: reuseKey,
          })
          .returning();

        const partyId = party[0]?.id;
        if (!partyId) throw new Error("Failed to create party");

        const members = await tx
          .insert(application)
          .values(
            params.travelers.map((t, index) => ({
              userId: params.userId,
              isGuest: params.isGuest,
              guestEmail: email,
              nationalityCode: params.nationalityCode,
              serviceId: t.serviceId,
              catalogCurrency: params.catalogCurrency,
              partyId,
              travelerRole: index === 0 ? "primary" : "additional",
              travelerKind: t.kind,
              travelerIndex: index,
              applicationStatus: "draft",
              paymentStatus: "unpaid",
              fulfillmentStatus: "not_started",
              draftExpiresAt,
              resumeTokenHash: params.resumeTokenHash,
            })),
          )
          .returning();

        const primary = members.find((m) => m.travelerRole === "primary");
        if (!primary) throw new Error("Failed to create primary application");

        if (fastTrackExtraId && processingSpeed) {
          const extraId = fastTrackExtraId;
          await tx.insert(applicationExtraSelection).values(
            members.map((member) => ({
              applicationId: member.id,
              extraId,
              selected: processingSpeed === "fast_track",
            })),
          );
        }

        for (const member of members) {
          await recordFunnelEvent(tx, {
            eventId: serverFunnelEventId(member.id, APPLY_FUNNEL_EVENTS.visaSelected),
            eventName: APPLY_FUNNEL_EVENTS.visaSelected,
            sessionId: `server:${member.id}`,
            applicationId: member.id,
            nationalityCode: params.nationalityCode,
            serviceId: member.serviceId,
            source: "server",
          });
          if (email) {
            await recordFunnelEvent(tx, {
              eventId: serverFunnelEventId(member.id, APPLY_FUNNEL_EVENTS.applicationLinkSaved),
              eventName: APPLY_FUNNEL_EVENTS.applicationLinkSaved,
              sessionId: `server:${member.id}`,
              applicationId: member.id,
              nationalityCode: params.nationalityCode,
              serviceId: member.serviceId,
              source: "server",
            });
          }
        }

        return partyId;
      } catch (error) {
        await tx.execute(sql`ROLLBACK TO SAVEPOINT draft_reuse_insert`);
        throw error;
      }
  };

  const claim = await reuseOrCreateDraft({
    lockKey,
    runLocked: async (key, fn) => {
      await lockDraftReuseKey(tx, key);
      return fn();
    },
    find: async () => {
      if (!visaServiceId || (!email && !params.userId)) return null;
      const rows = await loadDraftReuseCandidates(tx, { email, userId: params.userId });
      const picked = pickReusableDraft(rows, {
        email: email ?? "",
        nationalityCode: params.nationalityCode,
        serviceId: visaServiceId,
        now,
      });
      if (!picked) return null;
      const allowed = callerMayReuseDraft({
        row: picked,
        isGuest: params.isGuest,
        userId: params.userId,
        resumeCookiePlains: params.resumeCookiePlains ?? [],
        now,
      });
      return allowed ? picked.partyId : null;
    },
    create: () => insertDraft(lockKey),
    createUnkeyed: () => insertDraft(null),
  });

  if (claim.reused) return loadReused(claim.value);
  const created = await loadReused(claim.value);
  return { ...created, reused: false, resumeMaxAgeSeconds: ttlHours * 3600 };
}

export class CreatePartyDraftValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CreatePartyDraftValidationError";
  }
}
