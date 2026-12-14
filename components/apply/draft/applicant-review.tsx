"use client";

import { useEffect, useState, type FC, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { ApplyCompactStickySlot } from "@/components/apply/apply-compact-sticky-slot";
import { DoubleDecision } from "@/components/client/double-decision";
import { ClientInput } from "@/components/client/client-input";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import { fetchApiEnvelope } from "@/lib/portal/fetch-envelope";
import { apiHref } from "@/lib/app-href";
import { APPLY_FUNNEL_EVENTS } from "@/lib/analytics/apply-funnel";
import { trackEventOnce } from "@/lib/analytics/gtag-client";
import { setMetaAdvancedMatchingPhone } from "@/lib/analytics/meta-pixel-advanced-matching";
import { useClientAuthStore } from "@/lib/stores/client-auth-store";
import { APPLY_STEP3_VALIDATION_DISABLED } from "@/lib/apply/apply-flow-config";
import { reviewHighlightFields, type TApplicantFieldMeta } from "@/lib/apply/ocr-review-fields";
import { paymentReviewNavState } from "@/lib/apply/payment-review-nav";
import { parseDobInputToIsoUtc, type Readiness } from "@/lib/documents/validation-readiness";
import { cn } from "@/lib/utils";
import { DATE_API_KEYS, type ApplicantProfile, type ApplicantProfileFieldKey, type ExtractResponse } from "./types";
import { PhoneCountryField, type TPhoneNationalityOption } from "./phone-country-field";

import {
  applicantNationalityPrefill,
  isApplicantNationalityValidForReview,
} from "@/lib/apply/applicant-nationality-label";
import { nonEmptyPrefillKeys } from "@/lib/apply/prefill-keys";
import { applicantFieldValue, applyDateMask } from "./utils";

const APPLICANT_ROWS_WITHOUT_PHONE: Array<{
  key: ApplicantProfileFieldKey;
  apiKey: string;
  labelKey: string;
  placeholderKey: string;
}> = [
  {
    key: "fullName",
    apiKey: "fullName",
    labelKey: "draft.fields.fullName",
    placeholderKey: "draft.fields.fullNamePlaceholder",
  },
  {
    key: "dateOfBirth",
    apiKey: "dateOfBirth",
    labelKey: "draft.fields.dateOfBirth",
    placeholderKey: "draft.fields.dateOfBirthPlaceholder",
  },
  {
    key: "nationality",
    apiKey: "applicantNationality",
    labelKey: "draft.fields.nationality",
    placeholderKey: "draft.fields.nationalityPlaceholder",
  },
  {
    key: "passportNumber",
    apiKey: "passportNumber",
    labelKey: "draft.fields.passportNumber",
    placeholderKey: "draft.fields.passportNumberPlaceholder",
  },
  {
    key: "passportExpiryDate",
    apiKey: "passportExpiryDate",
    labelKey: "draft.fields.passportExpiry",
    placeholderKey: "draft.fields.passportExpiryPlaceholder",
  },
  {
    key: "placeOfBirth",
    apiKey: "placeOfBirth",
    labelKey: "draft.fields.placeOfBirth",
    placeholderKey: "draft.fields.placeOfBirthPlaceholder",
  },
  {
    key: "profession",
    apiKey: "profession",
    labelKey: "draft.fields.profession",
    placeholderKey: "draft.fields.professionPlaceholder",
  },
  {
    key: "address",
    apiKey: "address",
    labelKey: "draft.fields.address",
    placeholderKey: "draft.fields.addressPlaceholder",
  },
];

const APPLICANT_ROWS = [
  ...APPLICANT_ROWS_WITHOUT_PHONE,
  {
    key: "phone" as const,
    apiKey: "phone",
    labelKey: "draft.fields.phone",
    placeholderKey: "draft.fields.phonePlaceholder",
  },
];

const buildReadinessLabel = (
  readiness: string | null,
  paymentReadiness: Readiness,
  t: (key: string) => string,
  passportUploaded: boolean,
  destination: "payment" | "next" | "extras",
) => {
  if (paymentReadiness !== "ready") {
    return {
      text: passportUploaded ? t("draft.actionMessages.ocrFailed") : t("pay.blockedMissingDocs"),
      tone: "warn" as const,
    };
  }
  const readyText =
    destination === "payment" ? t("draft.continueToPayment") : t("draft.readyToContinue");
  if (APPLY_STEP3_VALIDATION_DISABLED) {
    return { text: readyText, tone: "neutral" as const };
  }
  switch (readiness) {
    case "ready":
      return { text: readyText, tone: "neutral" as const };
    case "blocked_validation":
      return { text: t("draft.needsAttentionCheckout"), tone: "warn" as const };
    case "blocked_missing_docs":
      return { text: t("draft.uploadRemainingDocs"), tone: "warn" as const };
    case "blocked_missing_required_fields":
      return { text: t("draft.completeRequiredDetails"), tone: "warn" as const };
    default:
      return null;
  }
};

export interface IApplicantReviewProps {
  applicationId: string;
  paymentApplicationId?: string;
  nationalityCode: string;
  nationalityName: string;
  nationalities: TPhoneNationalityOption[];
  applicant: ApplicantProfile;
  guestEmail: string | null;
  extraction: ExtractResponse["extraction"] | null;
  readiness: string | null;
  paymentReadiness: Readiness;
  missing: string[];
  documentsReady: boolean;
  passportUploaded: boolean;
  extractPending: boolean;
  waitForPassportExtract: () => Promise<void>;
  locked: boolean;
  onSaved: () => void;
  destination?: "payment" | "next" | "extras";
  onFinished?: () => void;
  onReplacePassport?: () => void;
  onPrevious?: () => void;
  fieldMeta?: TApplicantFieldMeta | null;
  /** Compact order total, rendered immediately before the step actions. */
  orderTotal?: ReactNode;
}

export const ApplicantReview: FC<IApplicantReviewProps> = ({
  applicationId,
  paymentApplicationId,
  nationalityCode,
  nationalityName,
  nationalities,
  applicant,
  guestEmail,
  extraction,
  readiness,
  paymentReadiness,
  missing,
  documentsReady,
  passportUploaded,
  extractPending,
  waitForPassportExtract,
  locked,
  onSaved,
  destination = "payment",
  onFinished,
  onReplacePassport,
  onPrevious,
  fieldMeta = null,
  orderTotal = null,
}) => {
  const t = useCustomerT();
  const router = useRouter();
  const signedInUserId = useClientAuthStore((s) => s.session?.user?.id);
  const prefilled = nonEmptyPrefillKeys(extraction?.prefill ?? null);

  const initial: Record<string, string> = {};
  for (const r of APPLICANT_ROWS) initial[r.apiKey] = applicantFieldValue(applicant, r.key, guestEmail);
  if (!applicant.nationality) {
    initial.applicantNationality = applicantNationalityPrefill(nationalityCode, nationalityName);
  }

  const [values, setValues] = useState<Record<string, string>>(initial);
  const [editedKeys, setEditedKeys] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [blurredKeys, setBlurredKeys] = useState<Set<string>>(() => new Set());

  const dirty = APPLICANT_ROWS.some((r) => (values[r.apiKey] ?? "") !== (initial[r.apiKey] ?? ""));
  const ocrHighlightFields = reviewHighlightFields({
    ocrMissingFields: extraction?.ocrMissingFields,
    ocrNeedsReviewFields: extraction?.ocrNeedsReviewFields,
    fieldMeta,
    valuesByApplicantKey: {
      fullName: values.fullName,
      dateOfBirth: values.dateOfBirth,
      nationality: values.applicantNationality,
      passportNumber: values.passportNumber,
      passportExpiryDate: values.passportExpiryDate,
      placeOfBirth: values.placeOfBirth,
      profession: values.profession,
      address: values.address,
    },
    locallyEdited: editedKeys,
  });
  const showOcrHighlightHint = ocrHighlightFields.length > 0;

  useEffect(() => {
    if (!dirty) return;
    trackEventOnce(
      APPLY_FUNNEL_EVENTS.detailsFieldsEdited,
      { application_id: applicationId },
      `${APPLY_FUNNEL_EVENTS.detailsFieldsEdited}:${applicationId}`,
    );
  }, [applicationId, dirty]);

  useEffect(() => {
    if (!signedInUserId) return;
    setMetaAdvancedMatchingPhone(values.phone);
  }, [signedInUserId, values.phone]);

  const paymentPath = `/apply/applications/${encodeURIComponent(paymentApplicationId ?? applicationId)}/payment`;
  const canContinueToPayment = !locked && paymentReadiness === "ready";

  const goToPayment = async () => {
    await waitForPassportExtract();
    if (!canContinueToPayment) return;
    trackEventOnce(
      APPLY_FUNNEL_EVENTS.applicantVerified,
      {
        application_id: paymentApplicationId ?? applicationId,
        nationality: nationalityCode,
      },
      `${APPLY_FUNNEL_EVENTS.applicantVerified}:${paymentApplicationId ?? applicationId}`,
    );
    if (onFinished) {
      onFinished();
      return;
    }
    router.push(paymentPath);
  };

  const persistPatch = async (
    current: Record<string, string>,
    opts: { navigate: boolean },
  ): Promise<boolean> => {
    const baseline = initial;
    const patch: Record<string, string> = {};
    for (const r of APPLICANT_ROWS) {
      const v = current[r.apiKey] ?? "";
      if (v === (baseline[r.apiKey] ?? "")) continue;
      if (r.apiKey === "dateOfBirth" || r.apiKey === "passportExpiryDate") {
        const trimmed = v.trim();
        if (trimmed === "") {
          patch[r.apiKey] = "";
        } else if (APPLY_STEP3_VALIDATION_DISABLED) {
          const iso = parseDobInputToIsoUtc(trimmed);
          if (iso) patch[r.apiKey] = iso;
        } else {
          const iso = parseDobInputToIsoUtc(trimmed);
          if (!iso) {
            if (opts.navigate) {
              setSaveError(
                r.apiKey === "dateOfBirth" ? t("draft.dateOfBirthInvalid") : t("draft.passportExpiryInvalid"),
              );
            }
            return false;
          }
          patch[r.apiKey] = iso;
        }
      } else {
        patch[r.apiKey] = v;
      }
    }
    if (Object.keys(patch).length === 0) {
      if (opts.navigate) setSaveMsg(t("draft.noChangesToSave"));
      return true;
    }
    if (opts.navigate) {
      setSaving(true);
      setSaveMsg(null);
      setSaveError(null);
    }
    const res = await fetchApiEnvelope<{ application: unknown }>(
      apiHref(`/applications/${applicationId}/profile`),
      { method: "PATCH", body: JSON.stringify(patch) },
    );
    if (opts.navigate) setSaving(false);
    if (!res.ok) {
      if (opts.navigate) {
        const details = res.error.details as { fieldErrors?: Record<string, string[]> } | undefined;
        const fieldErrs = details?.fieldErrors;
        if (fieldErrs && typeof fieldErrs === "object" && Object.keys(fieldErrs).length > 0) {
          const issues = Object.entries(fieldErrs)
            .map(([k, v]) => {
              const row = APPLICANT_ROWS.find((r) => r.apiKey === k);
              return `${row ? t(row.labelKey) : k}: ${Array.isArray(v) ? v[0] : v}`;
            })
            .join(" | ");
          setSaveError(t("draft.validationFailedPrefix", { issues }));
        } else {
          setSaveError(res.error.message);
        }
      }
      return false;
    }
    if (opts.navigate) setSaveMsg(t("draft.changesSaved"));
    onSaved();
    return true;
  };

  const handleSave = async () => {
    const ok = await persistPatch(values, { navigate: true });
    if (!ok) return;
    if (destination === "next" || destination === "extras") {
      onFinished?.();
      return;
    }
    if (canContinueToPayment && passportUploaded) {
      void goToPayment();
    }
  };

  useEffect(() => {
    if (!dirty || locked) return;
    const snapshot = values;
    const timer = window.setTimeout(() => {
      void persistPatch(snapshot, { navigate: false });
    }, 700);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- persistPatch is recreated each render
  }, [dirty, locked, values, applicationId]);

  const readinessLabel = buildReadinessLabel(
    readiness,
    paymentReadiness,
    t,
    passportUploaded,
    destination,
  );
  const showWarn = submitAttempted || blurredKeys.size > 0;
  const markBlurred = (key: string) => {
    setBlurredKeys((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };
  const isSecondary = !documentsReady;

  const onNext = async () => {
    if (locked) return;
    setSubmitAttempted(true);
    setSaveError(null);
    if (destination === "next" || destination === "extras") {
      if (!passportUploaded) {
        setSaveError(t("draft.passportRequiredToPay"));
        return;
      }
      if (extractPending) await waitForPassportExtract();
      if (dirty) {
        void handleSave();
        return;
      }
      onFinished?.();
      return;
    }
    const nav = paymentReviewNavState({
      passportUploaded,
      extractPending,
      paymentReady: canContinueToPayment,
    });
    if (nav === "need_passport") {
      setSaveError(t("draft.passportRequiredToPay"));
      return;
    }
    if (nav === "wait_extract") {
      await goToPayment();
      return;
    }
    if (nav === "blocked") {
      setSaveError(t("pay.blockedMissingDocs"));
      return;
    }
    if (!dirty) {
      await goToPayment();
      return;
    }
    void handleSave();
  };

  return (
    <section
      className={cn(
        "space-y-4 rounded-3xl border bg-card p-5 shadow-[0_18px_48px_rgba(1,32,49,0.07)] sm:p-6 md:p-8",
        isSecondary ? "border-border/60 bg-muted/15" : "border-border",
      )}
      data-clarity-mask="true"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1">
          <h2
            className={cn(
              "font-heading text-xl font-semibold tracking-tight",
              isSecondary && "text-muted-foreground",
            )}
          >
            {t("wizard.detailsTitle")}
          </h2>
          {isSecondary ? (
            <p className="text-muted-foreground text-sm font-normal">
              {passportUploaded
                ? t("draft.applicantSecondaryPassportUploaded")
                : t("draft.applicantSecondaryOptional")}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {readinessLabel && (readinessLabel.tone !== "warn" || showWarn) ? (
            <span
              className={cn(
                "inline-flex items-center gap-1 text-xs font-medium",
                readinessLabel.tone === "warn" ? "text-error" : "text-muted-foreground",
              )}
            >
              {readinessLabel.tone === "warn" ? (
                <AlertTriangle className="size-4" aria-hidden />
              ) : null}
              {readinessLabel.text}
            </span>
          ) : null}
        </div>
      </div>

      <div className="space-y-4 pt-2">
      {!APPLY_STEP3_VALIDATION_DISABLED && showWarn && missing.length > 0 && (
        <div className="border-error bg-error/5 border-b-2 px-3 py-2 text-sm">
          <p className="text-error font-semibold">{t("draft.requiredFieldsMissing")}</p>
          <p className="text-error/90 mt-1 text-xs">
            {missing
              .map((k) => {
                const row = APPLICANT_ROWS.find((r) => r.key === k);
                return row ? t(row.labelKey) : k;
              })
              .join(", ")}
          </p>
        </div>
      )}

      {showWarn && showOcrHighlightHint ? (
        <p id="ocr-review-hint" className="text-error text-sm font-semibold">
          {t("wizard.pleaseFill")}
        </p>
      ) : null}
      {onReplacePassport ? (
        <button
          type="button"
          className="text-link inline-flex min-h-11 items-center text-sm underline"
          onClick={onReplacePassport}
        >
          {t("wizard.replacePassport")}
        </button>
      ) : null}

      {locked && (
        <p className="text-muted-foreground bg-muted rounded px-3 py-2 text-xs">{t("draft.fieldsLockedPayment")}</p>
      )}

      <dl className="grid gap-3 sm:grid-cols-2" data-clarity-mask="true">
        {APPLICANT_ROWS_WITHOUT_PHONE.map((r) => {
          const isMissing = !APPLY_STEP3_VALIDATION_DISABLED && missing.includes(r.key);
          const isOcrHighlight = (ocrHighlightFields as readonly string[]).includes(r.key);
          const wasOcr = prefilled.has(r.key);
          const nationalityHighlight =
            r.key === "nationality" &&
            isOcrHighlight &&
            !isApplicantNationalityValidForReview(values.applicantNationality, nationalityCode, nationalityName);
          const revealed = submitAttempted || blurredKeys.has(r.key);
          const fieldInvalid =
            revealed &&
            ((isMissing && !values[r.apiKey]) || (r.key === "nationality" ? nationalityHighlight : isOcrHighlight));
          return (
            <div key={r.key}>
              <dt className="text-foreground flex flex-col gap-0.5 text-[11px] font-bold uppercase tracking-wide">
                <span className="flex flex-wrap items-center gap-1">
                  {t(r.labelKey)}
                  {wasOcr && (
                    <span className="bg-primary/10 text-primary rounded px-1 text-[10px]">
                      {t("draft.autoFilledBadge")}
                    </span>
                  )}
                </span>
              </dt>
              <dd className="mt-1">
                <ClientInput
                  type="text"
                  dir={r.apiKey === "address" ? "auto" : undefined}
                  inputMode={DATE_API_KEYS.has(r.apiKey) ? "numeric" : undefined}
                  maxLength={DATE_API_KEYS.has(r.apiKey) ? 10 : undefined}
                  readOnly={locked}
                  value={values[r.apiKey] ?? ""}
                  placeholder={t(r.placeholderKey)}
                  onChange={(e) => {
                    const v = DATE_API_KEYS.has(r.apiKey)
                      ? applyDateMask(e.target.value)
                      : e.target.value;
                    setValues((prev) => ({ ...prev, [r.apiKey]: v }));
                    setEditedKeys((prev) => new Set(prev).add(r.key));
                  }}
                  onBlur={() => {
                    markBlurred(r.key);
                    if (!locked && dirty) void persistPatch(values, { navigate: false });
                  }}
                  invalid={fieldInvalid}
                  aria-describedby={fieldInvalid && isOcrHighlight ? "ocr-review-hint" : undefined}
                  className={["min-h-11 h-11 rounded-xl", locked ? "cursor-not-allowed opacity-70" : ""].join(" ")}
                />
              </dd>
            </div>
          );
        })}
        <div key="phone">
          <dt className="text-foreground flex flex-col gap-0.5 text-[11px] font-bold uppercase tracking-wide">
            <span>{t("draft.fields.phone")}</span>
          </dt>
          <dd className="mt-1">
            <PhoneCountryField
              nationalities={nationalities}
              applicationNationalityCode={nationalityCode}
              storedPhone={values.phone ?? ""}
              disabled={locked}
              invalid={
                (submitAttempted || blurredKeys.has("phone")) &&
                !APPLY_STEP3_VALIDATION_DISABLED &&
                missing.includes("phone") &&
                !values.phone
              }
              onChange={(e164) => setValues((prev) => ({ ...prev, phone: e164 }))}
            />
          </dd>
        </div>
      </dl>

      <div className="space-y-2 pt-2">
        {orderTotal}
        <ApplyCompactStickySlot
          inline={
            <DoubleDecision
              dismissClassName="text-[15px]"
              dismissLabel={t("draft.previous")}
              onDismiss={() => (onPrevious ? onPrevious() : router.back())}
              confirmLabel={
                locked
                  ? undefined
                  : saving
                    ? t("draft.saving")
                    : extractPending
                      ? t("documents.readingPassport")
                      : destination === "payment"
                        ? t("draft.continueToPayment")
                        : t("common.continue")
              }
              onConfirm={locked ? undefined : () => void onNext()}
              confirmDisabled={
                saving || extractPending || (destination === "payment" && !canContinueToPayment)
              }
              confirmPending={saving || extractPending}
            />
          }
          sticky={
            <DoubleDecision
              dismissClassName="text-[15px]"
              dismissLabel={t("draft.previous")}
              onDismiss={() => (onPrevious ? onPrevious() : router.back())}
              confirmLabel={
                locked
                  ? undefined
                  : saving
                    ? t("draft.saving")
                    : extractPending
                      ? t("documents.readingPassport")
                      : destination === "payment"
                        ? t("draft.continueToPayment")
                        : t("common.continue")
              }
              onConfirm={locked ? undefined : () => void onNext()}
              confirmDisabled={
                saving || extractPending || (destination === "payment" && !canContinueToPayment)
              }
              confirmPending={saving || extractPending}
            />
          }
        />
        {!locked && saveMsg ? <p className="text-success text-xs">{saveMsg}</p> : null}
        {!locked && saveError ? <p className="text-error text-xs" role="alert">{saveError}</p> : null}
      </div>
      </div>
    </section>
  );
};
