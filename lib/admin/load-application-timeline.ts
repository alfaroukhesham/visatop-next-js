import { desc, eq, inArray } from "drizzle-orm";
import type { DbTransaction } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import {
  assembleApplicationTimeline,
  type TApplicationTimelineItem,
} from "@/lib/admin/assemble-application-timeline";

export const TIMELINE_FUNNEL_EVENT_LIMIT = 200;

export const timelineApplicationIds = (
  applicationId: string,
  memberIds: string[],
): string[] => (memberIds.length > 0 ? memberIds : [applicationId]);

/** Indexed first-party reads for the admin application timeline. No log stores or live provider APIs. */
export const loadApplicationTimeline = async (
  tx: DbTransaction,
  applicationId: string,
): Promise<TApplicationTimelineItem[]> => {
  const [app] = await tx
    .select({
      id: schema.application.id,
      partyId: schema.application.partyId,
      travelerIndex: schema.application.travelerIndex,
      travelerRole: schema.application.travelerRole,
      createdAt: schema.application.createdAt,
      updatedAt: schema.application.updatedAt,
    })
    .from(schema.application)
    .where(eq(schema.application.id, applicationId))
    .limit(1);
  if (!app) return [];

  const members = app.partyId
    ? await tx
        .select({
          id: schema.application.id,
          travelerIndex: schema.application.travelerIndex,
          travelerRole: schema.application.travelerRole,
          createdAt: schema.application.createdAt,
          updatedAt: schema.application.updatedAt,
        })
        .from(schema.application)
        .where(eq(schema.application.partyId, app.partyId))
    : [app];
  const appIds = timelineApplicationIds(
    applicationId,
    members.map((member) => member.id),
  );

  const [partyRow] = app.partyId
    ? await tx
        .select({ updatedAt: schema.applicationParty.updatedAt })
        .from(schema.applicationParty)
        .where(eq(schema.applicationParty.id, app.partyId))
        .limit(1)
    : [null];

  const [documents, payments, quotes, emails, funnelEvents] = await Promise.all([
    tx
      .select({
        id: schema.applicationDocument.id,
        applicationId: schema.applicationDocument.applicationId,
        documentType: schema.applicationDocument.documentType,
        status: schema.applicationDocument.status,
        createdAt: schema.applicationDocument.createdAt,
      })
      .from(schema.applicationDocument)
      .where(inArray(schema.applicationDocument.applicationId, appIds))
      .orderBy(desc(schema.applicationDocument.createdAt)),
    tx
      .select({
        id: schema.payment.id,
        provider: schema.payment.provider,
        status: schema.payment.status,
        amount: schema.payment.amount,
        currency: schema.payment.currency,
        createdAt: schema.payment.createdAt,
      })
      .from(schema.payment)
      .where(inArray(schema.payment.applicationId, appIds))
      .orderBy(desc(schema.payment.createdAt)),
    tx
      .select({
        id: schema.priceQuote.id,
        currency: schema.priceQuote.currency,
        totalAmount: schema.priceQuote.totalAmount,
        lockedAt: schema.priceQuote.lockedAt,
        createdAt: schema.priceQuote.createdAt,
      })
      .from(schema.priceQuote)
      .where(inArray(schema.priceQuote.applicationId, appIds)),
    tx
      .select({
        id: schema.transactionalEmailSent.id,
        kind: schema.transactionalEmailSent.kind,
        createdAt: schema.transactionalEmailSent.createdAt,
      })
      .from(schema.transactionalEmailSent)
      .where(inArray(schema.transactionalEmailSent.applicationId, appIds)),
    tx
      .select({
        id: schema.analyticsFunnelEvent.id,
        applicationId: schema.analyticsFunnelEvent.applicationId,
        eventName: schema.analyticsFunnelEvent.eventName,
        occurredAt: schema.analyticsFunnelEvent.occurredAt,
        metadata: schema.analyticsFunnelEvent.metadata,
      })
      .from(schema.analyticsFunnelEvent)
      .where(inArray(schema.analyticsFunnelEvent.applicationId, appIds))
      .orderBy(desc(schema.analyticsFunnelEvent.occurredAt))
      .limit(TIMELINE_FUNNEL_EVENT_LIMIT),
  ]);

  const documentIds = documents.map((doc) => doc.id);
  const extractionRows =
    documentIds.length === 0
      ? []
      : await tx
          .select({
            id: schema.applicationDocumentExtraction.id,
            documentId: schema.applicationDocumentExtraction.documentId,
            status: schema.applicationDocumentExtraction.status,
            startedAt: schema.applicationDocumentExtraction.startedAt,
            finishedAt: schema.applicationDocumentExtraction.finishedAt,
          })
          .from(schema.applicationDocumentExtraction)
          .where(inArray(schema.applicationDocumentExtraction.documentId, documentIds));

  const paymentIds = payments.map((row) => row.id);
  const paymentEvents =
    paymentIds.length === 0
      ? []
      : await tx
          .select({
            id: schema.paymentEvent.id,
            type: schema.paymentEvent.type,
            status: schema.paymentEvent.status,
            receivedAt: schema.paymentEvent.receivedAt,
          })
          .from(schema.paymentEvent)
          .where(inArray(schema.paymentEvent.paymentId, paymentIds));

  const documentsById = new Map(documents.map((doc) => [doc.id, doc]));

  return assembleApplicationTimeline({
    applications: members.map((member) => ({
      id: member.id,
      travelerIndex: member.travelerIndex,
      travelerRole: member.travelerRole,
      createdAt: member.createdAt,
      updatedAt: member.updatedAt,
    })),
    partyUpdatedAt: partyRow?.updatedAt ?? null,
    documents,
    extractions: extractionRows.map((row) => {
      const doc = documentsById.get(row.documentId);
      return {
        id: row.id,
        applicationId: doc?.applicationId ?? applicationId,
        documentType: doc?.documentType ?? null,
        status: row.status,
        startedAt: row.startedAt,
        finishedAt: row.finishedAt,
      };
    }),
    payments,
    quotes,
    paymentEvents,
    emails,
    funnelEvents,
  });
};
