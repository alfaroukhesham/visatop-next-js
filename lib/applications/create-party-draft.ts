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
  clearStaleDraftReuseKeys,
  draftReuseLockKey,
  loadDraftReuseCandidates,
  lockDraftReuseKey,
  pickReusableDraft,
  reuseOrCreateDraft,
} from "@/lib/applications/reuse-unpaid-draft";
import { asc, eq, sql } from "drizzle-orm";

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
  const lockKey = email && visaServiceId ? draftReuseLockKey(email, params.nationalityCode, visaServiceId) : null;

  const loadReused = async (partyId: string): Promise<TCreatePartyDraftResult> => {
    const [party] = await tx
      .select()
      .from(applicationParty)
      .where(eq(applicationParty.id, partyId))
      .limit(1);
    if (!party) throw new Error("Failed to load reusable draft");
    if (params.resumeTokenHash && params.resumeTokenHash !== party.resumeTokenHash) {
      const previousExpiresAt = new Date(now.getTime() + RESUME_TOKEN_GRACE_MS);
      await tx
        .update(applicationParty)
        .set({
          resumeTokenHash: params.resumeTokenHash,
          previousResumeTokenHash: party.resumeTokenHash,
          previousResumeTokenExpiresAt: previousExpiresAt,
          updatedAt: now,
        })
        .where(eq(applicationParty.id, partyId));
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
    const members = await tx
      .select()
      .from(application)
      .where(eq(application.partyId, partyId))
      .orderBy(asc(application.travelerIndex));
    const primary = members.find((member) => member.travelerRole === "primary") ?? members[0];
    if (!primary) throw new Error("Failed to load reusable draft");
    if (params.resumeTokenHash) primary.resumeTokenHash = params.resumeTokenHash;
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

  const claim = await reuseOrCreateDraft({
    lockKey,
    runLocked: async (key, fn) => {
      await lockDraftReuseKey(tx, key);
      return fn();
    },
    find: async () => {
      if (!email || !visaServiceId) return null;
      const rows = await loadDraftReuseCandidates(tx, email);
      const picked = pickReusableDraft(rows, {
        email,
        nationalityCode: params.nationalityCode,
        serviceId: visaServiceId,
        now,
      });
      return picked ? picked.partyId : null;
    },
    create: async () => {
      await tx.execute(sql`SAVEPOINT draft_reuse_insert`);
      try {
        if (lockKey) await clearStaleDraftReuseKeys(tx, lockKey, now);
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
            draftReuseKey: lockKey,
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
    },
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
