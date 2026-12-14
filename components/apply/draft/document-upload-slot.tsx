"use client";

import { useEffect, useRef, useState, type FC } from "react";
import Image from "next/image";
import { AlertTriangle, Camera, CheckCircle2, FileUp, Loader2 } from "lucide-react";
import { ClientButton } from "@/components/client/client-button";
import { ClientField } from "@/components/client/client-field";
import { useCustomerT } from "@/components/client/customer-i18n-provider";
import { apiHref, publicAsset } from "@/lib/app-href";
import { customerUploadErrorMessage, customerUploadStateLabel } from "@/lib/apply/customer-upload-copy";
import { passportExtractErrorCopy } from "@/lib/apply/ocr-customer-copy";
import { formatRetryAfterWait } from "@/lib/applications/document-rate-limit";
import { cn } from "@/lib/utils";
import type { TDocumentUploadSource } from "@/lib/analytics/document-upload-events";
import { trackUploadPickerCancel } from "@/lib/analytics/upload-client-events";
import { MIME_BY_TYPE, type DocType, type PublicDocument, type TUploadSlotError } from "./types";

export interface IDocumentUploadSlotProps {
  label: string;
  description: string;
  currentDoc: PublicDocument | null;
  docType: DocType;
  applicationId: string;
  uploading: boolean;
  uploadPercent: number | null;
  lastError: TUploadSlotError | null;
  addLater?: boolean;
  showCaptureGuidance?: boolean;
  showPhotoGuidance?: boolean;
  stackActions?: boolean;
  ocrNotice?: string | null;
  /** Reading is status. A complete read is success. A partial read stays an alert. */
  ocrNoticeTone?: "status" | "success" | "alert";
  /** Extract failure. Replaces the reading line below lg. Desktop keeps the page banner. */
  extractError?: string | null;
  onUpload: (file: File, source: TDocumentUploadSource) => void;
  onCancelUpload: () => void;
}

export const DocumentUploadSlot: FC<IDocumentUploadSlotProps> = ({
  label,
  description,
  currentDoc,
  docType,
  applicationId,
  uploading,
  uploadPercent,
  lastError,
  addLater = false,
  showCaptureGuidance = false,
  showPhotoGuidance = false,
  stackActions = false,
  ocrNotice = null,
  ocrNoticeTone = "alert",
  extractError = null,
  onUpload,
  onCancelUpload,
}) => {
  const t = useCustomerT();
  const inputId = `file-${docType}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const lastFileRef = useRef<File | null>(null);
  const lastSourceRef = useRef<TDocumentUploadSource>("file");
  const pickerPendingRef = useRef(false);
  const [noFileSelected, setNoFileSelected] = useState(false);
  const [localPreview, setLocalPreview] = useState<{ name: string; url: string } | null>(null);
  const cameraFacing = docType === "personal_photo" ? "user" : "environment";
  const errorMessage = lastError
    ? customerUploadErrorMessage(
        lastError.code,
        t,
        lastError.code === "RATE_LIMITED"
          ? {
              wait: formatRetryAfterWait((lastError.retryAfterSeconds ?? 60) * 1000),
            }
          : undefined,
      )
      : null;
  const extractCopy = extractError ? passportExtractErrorCopy(extractError) : null;
  const passport = docType === "passport_copy";
  const mobileSlotError = passport ? (errorMessage ?? extractCopy) : null;

  useEffect(() => {
    if (!lastError) return;
    rootRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [lastError]);

  useEffect(() => {
    const onFocus = () => {
      window.setTimeout(() => {
        if (!pickerPendingRef.current) return;
        pickerPendingRef.current = false;
        setNoFileSelected(true);
        trackUploadPickerCancel(docType);
      }, 300);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [docType]);

  const markPickerCancelled = () => {
    pickerPendingRef.current = false;
    setNoFileSelected(true);
    trackUploadPickerCancel(docType);
  };

  const armPicker = (input: HTMLInputElement | null) => {
    pickerPendingRef.current = true;
    input?.click();
  };

  const handleFileChosen = (source: TDocumentUploadSource) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!file) {
      markPickerCancelled();
      return;
    }
    pickerPendingRef.current = false;
    setNoFileSelected(false);
    lastFileRef.current = file;
    lastSourceRef.current = source;
    setLocalPreview((current) => {
      if (current?.url && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(current.url);
      const url =
        file.type.startsWith("image/") && typeof URL.createObjectURL === "function"
          ? URL.createObjectURL(file)
          : "";
      return { name: file.name, url };
    });
    onUpload(file, source);
  };

  const retryLastFile = () => {
    const file = lastFileRef.current;
    if (!file) {
      fileInputRef.current?.click();
      return;
    }
    onUpload(file, lastSourceRef.current);
  };

  return (
    <div
      ref={rootRef}
      className="scroll-mt-[130px] space-y-3 rounded-2xl border-2 border-border bg-card p-5 shadow-[0_10px_28px_rgba(1,32,49,0.05)]"
      data-clarity-mask="true"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-foreground text-sm font-bold uppercase tracking-wide">{label}</p>
          <p className="text-muted-foreground mt-1 text-xs leading-relaxed">{description}</p>
        </div>
        {addLater ? (
          <span className="bg-muted text-muted-foreground shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wide">
            {t("documents.addLater")}
          </span>
        ) : null}
      </div>

      {showCaptureGuidance ? (
        <div className="border-secondary/20 bg-muted/40 space-y-3 rounded-xl border p-3">
          <Image
            src={publicAsset("/apply/passport-bio-specimen.svg")}
            alt={t("documents.examplePassportAlt")}
            width={640}
            height={420}
            className="mx-auto h-auto w-full max-w-sm rounded-lg border border-border"
            data-clarity-mask="true"
            unoptimized
          />
          <ul className="text-muted-foreground list-disc space-y-1 ps-4 text-xs leading-relaxed">
            <li>{t("documents.captureTip1")}</li>
            <li>{t("documents.captureTip2")}</li>
            <li>{t("documents.captureTip3")}</li>
          </ul>
          <p className="text-muted-foreground text-xs leading-relaxed">{t("documents.privacyNote")}</p>
        </div>
      ) : null}

      {showPhotoGuidance ? (
        <div className="border-secondary/20 bg-muted/40 space-y-3 rounded-xl border p-3">
          <div
            className="border-secondary/40 mx-auto h-32 w-24 rounded-[50%] border-2 border-dashed"
            aria-hidden
          />
          <p className="text-foreground hidden text-sm font-medium [@media(max-width:1024px)]:block">
            {t("documents.photoRequiredBeforePayment")}
          </p>
          <ul className="text-muted-foreground list-disc space-y-1 ps-4 text-xs leading-relaxed">
            <li>{t("documents.photoTip1")}</li>
            <li>{t("documents.photoTip2")}</li>
            <li>{t("documents.photoTip3")}</li>
          </ul>
        </div>
      ) : null}

      {mobileSlotError ? (
        <div
          className="text-destructive flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm lg:hidden"
          role="alert"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="font-medium">{mobileSlotError}</span>
        </div>
      ) : null}

      {ocrNotice && !errorMessage ? (
        ocrNoticeTone === "status" ? (
          <div
            className={cn(
              "text-foreground flex items-start gap-2 rounded-xl border border-border bg-muted/40 p-3 text-sm",
              extractCopy && "max-lg:hidden",
            )}
            role="status"
          >
            <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden />
            <span className="font-medium">{ocrNotice}</span>
          </div>
        ) : ocrNoticeTone === "success" ? (
          <div
            className={cn(
              "text-foreground flex items-start gap-2 rounded-xl border border-success/30 bg-success/10 p-3 text-sm",
              extractCopy && "max-lg:hidden",
            )}
            role="status"
          >
            <CheckCircle2 className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="font-medium">{ocrNotice}</span>
          </div>
        ) : (
          <div
            className={cn(
              "text-destructive flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm",
              extractCopy && "max-lg:hidden",
            )}
            role="alert"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="font-medium">{ocrNotice}</span>
          </div>
        )
      ) : null}

      {currentDoc ? (
        <div className="border-secondary/20 bg-secondary/5 space-y-2 rounded-xl border p-3" data-clarity-mask="true">
          <p
            className={`inline-flex items-center gap-1 text-sm font-semibold ${lastError ? "text-destructive" : "text-success"}`}
            {...(lastError ? { role: "alert" as const } : {})}
          >
            {lastError ? (
              <AlertTriangle className="size-4 shrink-0" aria-hidden />
            ) : (
              <CheckCircle2 className="size-4" aria-hidden />
            )}
            {lastError
              ? errorMessage
                ? `${t("documents.previousFileKept")} ${errorMessage}`
                : t("documents.previousFileKept")
              : customerUploadStateLabel(true, t)}
          </p>
          {!lastError ? (
            <p className="sr-only" role="status" data-testid="upload-confirmation">
              {t("documents.uploadConfirmed", {
                fileName: currentDoc.originalFilename?.trim() || localPreview?.name || label,
              })}
            </p>
          ) : null}
          {currentDoc.contentType?.startsWith("image/") || localPreview?.url ? (
            <Image
              src={
                localPreview?.url ||
                apiHref(`/applications/${applicationId}/documents/${currentDoc.id}/preview`)
              }
              alt=""
              width={96}
              height={128}
              unoptimized
              className="h-24 w-auto rounded-lg border border-border object-cover"
              data-clarity-mask="true"
              data-testid="upload-thumb"
            />
          ) : null}
          <a
            href={apiHref(`/applications/${applicationId}/documents/${currentDoc.id}/preview`)}
            target="_blank"
            rel="noreferrer"
            className="text-link inline-flex min-h-11 items-center text-xs hover:underline"
            data-clarity-mask="true"
          >
            {t("documents.preview")}
          </a>
        </div>
      ) : (
        <p className="text-muted-foreground flex items-center gap-2 text-xs">
          <FileUp className="text-secondary size-4" aria-hidden />
          {customerUploadStateLabel(false, t)}
        </p>
      )}

      <div className="border-secondary/30 bg-muted/30 rounded-xl border-2 border-dashed p-3">
        <ClientField id={inputId} label={label} labelClassName="sr-only">
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture={cameraFacing}
            onChange={handleFileChosen("camera")}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
          />
          <input
            ref={fileInputRef}
            id={inputId}
            type="file"
            accept={MIME_BY_TYPE[docType]}
            onChange={handleFileChosen("file")}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
          />
          {errorMessage ? (
            <div className="text-destructive flex flex-col gap-2 py-1 text-sm">
              <p
                className={cn(
                  "flex items-start gap-2 font-medium",
                  passport && "max-lg:hidden",
                )}
                role="alert"
                aria-live="assertive"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>{errorMessage}</span>
              </p>
              <ClientButton
                type="button"
                variant="outline"
                className="h-11 min-h-11 w-full rounded-xl sm:w-auto"
                onClick={retryLastFile}
              >
                {t("documents.retry")}
              </ClientButton>
            </div>
          ) : null}
          {noFileSelected && !uploading ? (
            <p
              className="text-destructive flex items-start gap-2 py-1 text-sm font-medium"
              role="alert"
              data-testid="no-file-selected"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>{t("documents.noFileSelected")}</span>
            </p>
          ) : null}
          {uploading ? (
            <div className="space-y-3 py-1">
              <output className="text-muted-foreground text-xs">
                {uploadPercent === null
                  ? t("documents.uploading")
                  : t("documents.uploadingPercent", { percent: uploadPercent })}
              </output>
              <progress
                className="bg-muted h-2 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary"
                max={100}
                value={uploadPercent ?? 0}
              />
              <ClientButton
                type="button"
                variant="outline"
                className="h-11 min-h-11 w-full rounded-xl"
                onClick={onCancelUpload}
              >
                {t("documents.cancelUpload")}
              </ClientButton>
            </div>
          ) : (
            <div className={stackActions ? "flex flex-col gap-2" : "flex flex-col gap-2 sm:flex-row"}>
              <ClientButton
                type="button"
                brand="blue"
                className="h-11 min-h-11 w-full rounded-xl sm:flex-1"
                onClick={() => armPicker(cameraInputRef.current)}
                aria-label={t("documents.takePhotoAria", { label })}
              >
                <Camera className="size-4" aria-hidden />
                {t("documents.takePhoto")}
              </ClientButton>
              <ClientButton
                type="button"
                variant="outline"
                className="h-11 min-h-11 w-full rounded-xl sm:flex-1"
                onClick={() => armPicker(fileInputRef.current)}
                aria-label={t("documents.chooseFileAria", { label })}
              >
                {currentDoc ? t("documents.replace") : t("documents.chooseFile")}
              </ClientButton>
            </div>
          )}
        </ClientField>
      </div>
    </div>
  );
};
