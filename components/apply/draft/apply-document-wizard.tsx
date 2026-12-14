"use client";

import { useEffect, useMemo, type FC } from "react";
import { ShieldCheck } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { ClientButton } from "@/components/client/client-button";
import {
  APPLY_PRIMARY_CTA_CLASS,
  APPLY_PRIMARY_CTA_ROW_CLASS,
  APPLY_STEP_PREVIOUS_CLASS,
} from "@/components/apply/apply-primary-cta";
import { useCustomerLocale, useCustomerT } from "@/components/client/customer-i18n-provider";
import { APPLY_FUNNEL_EVENTS } from "@/lib/analytics/apply-funnel";
import { tagClarityApplyScreen } from "@/lib/analytics/clarity-apply-screen";
import { trackEventOnce } from "@/lib/analytics/gtag-client";
import { useCheckoutQuoteOptional } from "@/components/apply/checkout-quote-provider";
import {
  applyExtrasHref,
  applyPreviousHref,
  applyWizardHref,
  nextApplyScreen,
  parseApplyWizardQuery,
  resolveApplyScreen,
  type TApplyWizardCursor,
  type TApplyWizardMember,
  type TApplyWizardStep,
} from "@/lib/apply/apply-wizard";
import { insuranceStepOffered } from "@/lib/checkout-extras/party-insurance";
import {
  ocrStatusForDraftUi,
  passportOcrNoticeTone,
  passportSlotOcrNotice,
} from "@/lib/apply/ocr-customer-copy";
import { translateDocumentSlot } from "@/lib/apply/document-slot-i18n";
import type { TDocumentSlot } from "@/lib/apply/document-requirements";
import { fetchApiEnvelope } from "@/lib/portal/fetch-envelope";
import { apiHref } from "@/lib/app-href";
import { computeValidation } from "@/lib/documents/validation-readiness";
import type { TPublicPartyMember } from "@/lib/applications/load-party-members";
import type { PublicApplication } from "@/lib/applications/public-application";
import { ApplicantReview } from "./applicant-review";
import { DocumentUploadSlot } from "./document-upload-slot";
import type { DocType, ExtractResponse, PublicDocument, TUploadSlotError } from "./types";
import type { TPhoneNationalityOption } from "./phone-country-field";
import { ApplyOrderTotal } from "@/components/apply/apply-order-total";
import {
  APPLY_STICKY_CTA_MEDIA_QUERY,
  ApplyReadyContinue,
  compactContinueAlwaysShort,
} from "@/components/apply/apply-ready-continue";
import { useNarrowViewport } from "@/lib/client/use-narrow-viewport";
import { ReadyDocumentAccordion, type TReadyDocumentIcon } from "./ready-document-accordion";

type TMemberView = {
  app: PublicApplication | null;
  slots: TDocumentSlot[];
  docsByType: Partial<Record<DocType, PublicDocument | null>>;
  uploading: DocType | null;
  uploadPercent: number | null;
  lastUploadErrors: Partial<Record<DocType, TUploadSlotError | null>>;
  extracting: boolean;
  extractResult: ExtractResponse | null;
  nationalityName: string;
  docsLoading: boolean;
};

export interface IApplyDocumentWizardProps {
  applicationId: string;
  members: TPublicPartyMember[];
  memberViews: Record<string, TMemberView>;
  nationalities: TPhoneNationalityOption[];
  uploadPresence: Parameters<typeof computeValidation>[0]["uploads"];
  wizardCursor: TApplyWizardCursor | null;
  setWizardCursor: (cursor: TApplyWizardCursor) => void;
  onUpload: (type: DocType, file: File, source: "camera" | "file") => void;
  onCancelUpload: () => void;
  setSelectedMemberId: (memberId: string) => void;
  waitForPassportExtract: () => Promise<void>;
  onSaved: () => void;
  /** Extract failure. The passport card shows it below lg; desktop keeps the banner. */
  passportExtractError?: string | null;
}

const iconForSlot = (key: string): TReadyDocumentIcon => {
  if (key === "personal_photo") return "photo";
  if (key === "bank_statement_6m") return "bank";
  if (key === "passport_copy") return "passport";
  return "file";
};

export const ApplyDocumentWizard: FC<IApplyDocumentWizardProps> = ({
  applicationId,
  members,
  memberViews,
  nationalities,
  uploadPresence,
  wizardCursor,
  setWizardCursor,
  onUpload,
  onCancelUpload,
  setSelectedMemberId,
  waitForPassportExtract,
  onSaved,
  passportExtractError = null,
}) => {
  const t = useCustomerT();
  const locale = useCustomerLocale();
  const router = useRouter();
  const compactCta = useNarrowViewport(APPLY_STICKY_CTA_MEDIA_QUERY);
  const quote = useCheckoutQuoteOptional();
  const extrasOn = insuranceStepOffered(quote?.preview ?? null);
  const searchParams = useSearchParams();
  const ordered = useMemo(
    () => members.slice().sort((a, b) => a.travelerIndex - b.travelerIndex),
    [members],
  );
  const wizardMembers: TApplyWizardMember[] = ordered.map((member) => ({
    applicationId: member.applicationId,
    hasPassport: Boolean(memberViews[member.applicationId]?.docsByType.passport_copy),
  }));
  const requested = parseApplyWizardQuery(searchParams.get("screen"), searchParams.get("traveller"));
  const resolved = resolveApplyScreen({
    members: wizardMembers,
    cursor: wizardCursor,
    requested,
  });

  const resolvedKey = `${resolved.screen}:${resolved.travellerId ?? ""}`;
  useEffect(() => {
    if (resolved.screen === "payment") {
      if (quote?.loading && !quote.preview) return;
      router.replace(
        extrasOn ? applyExtrasHref(applicationId) : applyWizardHref(applicationId, resolved),
      );
      return;
    }
    const hereTraveller = searchParams.get("traveller");
    if (
      searchParams.get("screen") === resolved.screen &&
      (hereTraveller ?? null) === (resolved.travellerId ?? null)
    ) {
      return;
    }
    router.replace(applyWizardHref(applicationId, resolved));
  }, [applicationId, extrasOn, quote?.loading, quote?.preview, resolved, resolvedKey, router, searchParams]);

  useEffect(() => {
    if (resolved.screen === "ready" || resolved.screen === "payment" || !resolved.travellerId) return;
    setSelectedMemberId(resolved.travellerId);
  }, [resolved, setSelectedMemberId]);

  useEffect(() => {
    if (resolved.screen === "payment") return;
    tagClarityApplyScreen(resolved.screen);
    if (resolved.screen === "ready") {
      trackEventOnce(
        APPLY_FUNNEL_EVENTS.docsReadyViewed,
        { application_id: applicationId },
        `${APPLY_FUNNEL_EVENTS.docsReadyViewed}:${applicationId}`,
      );
    }
    if (resolved.screen === "details" && resolved.travellerId) {
      trackEventOnce(
        APPLY_FUNNEL_EVENTS.detailsReviewViewed,
        { application_id: resolved.travellerId },
        `${APPLY_FUNNEL_EVENTS.detailsReviewViewed}:${resolved.travellerId}`,
      );
    }
  }, [applicationId, resolvedKey, resolved.screen, resolved.travellerId]);

  const confirmAndGo = async (current: TApplyWizardStep) => {
    const next = nextApplyScreen(wizardMembers, current);
    setWizardCursor({ screen: current.screen, travellerId: current.travellerId });
    void fetchApiEnvelope(apiHref(`/applications/${encodeURIComponent(applicationId)}/wizard-cursor`), {
      method: "POST",
      body: JSON.stringify({ screen: current.screen, travellerId: current.travellerId }),
    });
    if (next.screen === "payment" && extrasOn) {
      router.push(applyExtrasHref(applicationId));
      return;
    }
    router.push(applyWizardHref(applicationId, next));
  };

  if (resolved.screen === "payment" || wizardMembers.length === 0) return null;

  const travellerId = resolved.travellerId;
  const memberIndex = ordered.findIndex((member) => member.applicationId === travellerId);
  const showTraveller = ordered.length > 1 && resolved.screen !== "ready";
  const view = travellerId ? memberViews[travellerId] : null;
  const primary = ordered[0];
  const primaryApp = primary ? memberViews[primary.applicationId]?.app : null;

  if (resolved.screen === "ready" && primaryApp) {
    const laterByKey = new Map<string, TDocumentSlot>();
    for (const member of ordered) {
      for (const slot of memberViews[member.applicationId]?.slots ?? []) {
        if (slot.key !== "passport_copy" && !laterByKey.has(slot.key)) laterByKey.set(slot.key, slot);
      }
    }
    const later = [...laterByKey.values()];
    const tripHref = applyPreviousHref(applicationId, wizardMembers, resolved, primaryApp.nationalityCode);
    return (
      <section className="space-y-5" data-apply-ready-section="">
        <h1 className="font-heading text-foreground text-xl font-semibold tracking-tight md:text-[1.75rem]">
          {t("wizard.readyTitle")}
        </h1>
        <p className="text-foreground text-sm leading-relaxed">{t("wizard.readyInstruction")}</p>
        <ReadyDocumentAccordion
          neededNow={[
            {
              key: "passport_copy",
              label: t("wizard.passportNow"),
              description: t("documents.slots.passportCopy.description"),
              icon: "passport",
            },
          ]}
          addLater={later.map((slot) => {
            const copy = translateDocumentSlot(slot, t);
            return {
              key: slot.key,
              label: copy.label,
              description: copy.description,
              icon: iconForSlot(slot.key),
              tip: slot.key === "personal_photo" ? t("wizard.takesTwoMinutes") : null,
            };
          })}
        />
        <p className="text-muted-foreground text-sm">{t("wizard.takesTwoMinutes")}</p>
        <p className="text-muted-foreground flex items-center gap-2 text-xs">
          <ShieldCheck className="size-4 shrink-0" aria-hidden />
          {t("wizard.encrypted")}
        </p>
        {compactCta ? null : (
          <div className="lg:hidden">
            <ApplyOrderTotal
              applicationId={applicationId}
              nationalityCode={primaryApp.nationalityCode}
              currency={primaryApp.catalogCurrency}
              serviceIds={ordered.map((member) => member.serviceId)}
            />
          </div>
        )}
        <ApplyReadyContinue
          orderTotal={
            compactCta ? (
              <ApplyOrderTotal
                className="text-start"
                applicationId={applicationId}
                nationalityCode={primaryApp.nationalityCode}
                currency={primaryApp.catalogCurrency}
                serviceIds={ordered.map((member) => member.serviceId)}
              />
            ) : null
          }
          previousLabel={t("common.previous")}
          compactShortLabel={t("common.continue")}
          compactAlwaysShort={compactContinueAlwaysShort(locale)}
          onPrevious={() => router.push(tripHref)}
          onClick={() => void confirmAndGo({ screen: "ready", travellerId: null })}
        >
          {t("wizard.continueWithDocuments")}
        </ApplyReadyContinue>
      </section>
    );
  }

  if (!view || !travellerId || view.docsLoading || !view.app) return null;

  const passportDoc = view.docsByType.passport_copy ?? null;
  const passportOcrStatus = ocrStatusForDraftUi(
    view.extractResult?.extraction.status,
    view.app.passportExtraction.status,
  );
  const laterSlots = view.slots.filter((slot) => slot.key !== "passport_copy");
  const otherDocsUploaded = laterSlots.some((slot) => view.docsByType[slot.key as DocType]);
  const isLast = ordered[ordered.length - 1]?.applicationId === travellerId;

  return (
    <section className="space-y-5" data-clarity-mask="true">
      {showTraveller && memberIndex >= 0 ? (
        <p
          className="text-secondary text-xs font-bold uppercase tracking-wide"
          data-testid="traveler-progress"
        >
          {t("wizard.travellerProgress", { current: memberIndex + 1, total: ordered.length })}
        </p>
      ) : null}
      {resolved.screen === "passport" ? (
        <>
          <h1 className="font-heading text-foreground text-xl font-semibold tracking-tight">
            {t("documents.slots.passportCopy.label")}
          </h1>
          <DocumentUploadSlot
            label={t("documents.slots.passportCopy.label")}
            description={t("documents.slots.passportCopy.description")}
            currentDoc={passportDoc}
            docType="passport_copy"
            applicationId={travellerId}
            uploading={view.uploading === "passport_copy"}
            uploadPercent={view.uploading === "passport_copy" ? view.uploadPercent : null}
            lastError={view.lastUploadErrors.passport_copy ?? null}
            showCaptureGuidance
            stackActions
            onUpload={(file, source) => onUpload("passport_copy", file, source)}
            onCancelUpload={onCancelUpload}
            ocrNotice={passportSlotOcrNotice(passportOcrStatus, view.extracting, t)}
            ocrNoticeTone={passportOcrNoticeTone(view.extracting, passportOcrStatus)}
            extractError={passportExtractError}
          />
          <div className="lg:hidden">
            <ApplyOrderTotal
              applicationId={applicationId}
              nationalityCode={view.app.nationalityCode}
              currency={view.app.catalogCurrency}
              serviceIds={ordered.map((member) => member.serviceId)}
            />
          </div>
          <div className={APPLY_PRIMARY_CTA_ROW_CLASS}>
            <ClientButton
              variant="outline"
              brand="white"
              className={APPLY_STEP_PREVIOUS_CLASS}
              type="button"
              onClick={() => router.push(applyPreviousHref(applicationId, wizardMembers, resolved))}
            >
              {t("common.previous")}
            </ClientButton>
            <ClientButton
              brand="cta"
              className={APPLY_PRIMARY_CTA_CLASS}
              type="button"
              disabled={!passportDoc || view.uploading === "passport_copy"}
              onClick={() => void confirmAndGo({ screen: "passport", travellerId })}
            >
              {t("common.continue")}
            </ClientButton>
          </div>
        </>
      ) : null}
      {resolved.screen === "other" ? (
        <>
          <h1 className="font-heading text-foreground text-xl font-semibold tracking-tight">
            {t("wizard.otherTitle")}
          </h1>
          {laterSlots.map((slot) => {
            const type = slot.key as DocType;
            const copy = translateDocumentSlot(slot, t);
            return (
              <DocumentUploadSlot
                key={slot.key}
                label={copy.label}
                description={copy.description}
                currentDoc={view.docsByType[type] ?? null}
                docType={type}
                applicationId={travellerId}
                uploading={view.uploading === type}
                uploadPercent={view.uploading === type ? view.uploadPercent : null}
                lastError={view.lastUploadErrors[type] ?? null}
                addLater={slot.key !== "personal_photo"}
                showPhotoGuidance={slot.key === "personal_photo"}
                stackActions
                onUpload={(file, source) => onUpload(type, file, source)}
                onCancelUpload={onCancelUpload}
              />
            );
          })}
          {laterSlots.some((slot) => slot.key !== "personal_photo") ? (
            <p className="text-muted-foreground text-center text-xs">{t("wizard.addAfterPayment")}</p>
          ) : null}
          <div className="lg:hidden">
            <ApplyOrderTotal
              applicationId={applicationId}
              nationalityCode={view.app.nationalityCode}
              currency={view.app.catalogCurrency}
              serviceIds={ordered.map((member) => member.serviceId)}
            />
          </div>
          <div className={APPLY_PRIMARY_CTA_ROW_CLASS}>
            <ClientButton
              variant="outline"
              brand="white"
              className={APPLY_STEP_PREVIOUS_CLASS}
              type="button"
              onClick={() => router.push(applyPreviousHref(applicationId, wizardMembers, resolved))}
            >
              {t("common.previous")}
            </ClientButton>
            <ClientButton
              brand="cta"
              className={APPLY_PRIMARY_CTA_CLASS}
              type="button"
              disabled={view.uploading !== null}
              onClick={() => {
                const eventName = otherDocsUploaded
                  ? APPLY_FUNNEL_EVENTS.otherDocsUploaded
                  : APPLY_FUNNEL_EVENTS.otherDocsSkipped;
                trackEventOnce(eventName, { application_id: travellerId }, `${eventName}:${travellerId}`);
                void confirmAndGo({ screen: "other", travellerId });
              }}
            >
              {otherDocsUploaded ? t("common.continue") : t("wizard.skipForNow")}
            </ClientButton>
          </div>
        </>
      ) : null}
      {resolved.screen === "details" ? (
        <ApplicantReview
          applicationId={travellerId}
          paymentApplicationId={primary?.applicationId ?? applicationId}
          nationalityCode={view.app.nationalityCode}
          nationalityName={view.nationalityName}
          nationalities={nationalities}
          applicant={view.app.applicant}
          guestEmail={view.app.guestEmail}
          extraction={view.extractResult?.extraction ?? null}
          readiness={
            computeValidation({
              profile: {
                ...view.app.applicant,
                email: view.app.isGuest ? view.app.guestEmail : "signed-in",
              },
              uploads: uploadPresence,
              now: new Date(),
            }).readiness
          }
          paymentReadiness={
            computeValidation({
              profile: {
                ...view.app.applicant,
                email: view.app.isGuest ? view.app.guestEmail : "signed-in",
              },
              uploads: uploadPresence,
              now: new Date(),
            }).paymentReadiness
          }
          missing={
            computeValidation({
              profile: {
                ...view.app.applicant,
                email: view.app.isGuest ? view.app.guestEmail : "signed-in",
              },
              uploads: uploadPresence,
              now: new Date(),
            }).requiredFieldsMissing
          }
          documentsReady={Boolean(passportDoc)}
          passportUploaded={Boolean(passportDoc)}
          extractPending={view.extracting}
          waitForPassportExtract={waitForPassportExtract}
          locked={view.app.checkoutState === "pending" || view.app.paymentStatus === "paid"}
          onSaved={onSaved}
          destination={isLast ? (extrasOn ? "extras" : "payment") : "next"}
          onFinished={() => void confirmAndGo({ screen: "details", travellerId })}
          onReplacePassport={() =>
            router.push(applyWizardHref(applicationId, { screen: "passport", travellerId }))
          }
          onPrevious={() =>
            router.push(applyPreviousHref(applicationId, wizardMembers, resolved))
          }
          fieldMeta={view.app.applicantFieldMeta}
          orderTotal={
            <div className="lg:hidden">
              <ApplyOrderTotal
                applicationId={applicationId}
                nationalityCode={view.app.nationalityCode}
                currency={view.app.catalogCurrency}
                serviceIds={ordered.map((member) => member.serviceId)}
              />
            </div>
          }
        />
      ) : null}
    </section>
  );
};
