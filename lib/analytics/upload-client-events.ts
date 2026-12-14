"use client";

import * as Sentry from "@sentry/nextjs";
import { readClarity } from "@/lib/analytics/clarity";
import { isSentryEnabled } from "@/lib/observability/sentry-env";

const DOC_TYPE = /^[a-z0-9_]{1,64}$/;
const ERROR_CODE = /^[A-Z0-9_]{1,64}$/;

const safeDocType = (docType: string): string => (DOC_TYPE.test(docType) ? docType : "unknown");

const safeErrorCode = (code: string): string => (ERROR_CODE.test(code) ? code : "UPLOAD_FAILED");

const clarityEvent = (event: string, tags: Record<string, string>): void => {
  const clarity = readClarity();
  if (!clarity) return;
  clarity("event", event);
  for (const [key, value] of Object.entries(tags)) {
    clarity("set", key, value);
  }
};

const sentryEvent = (message: string, tags: Record<string, string>, level: "info" | "warning"): void => {
  if (!isSentryEnabled()) return;
  Sentry.captureMessage(message, { level, tags });
};

/** Picker or camera closed without a file. No filename or other personal data. */
export const trackUploadPickerCancel = (docType: string): void => {
  const tags = { upload_doc_type: safeDocType(docType) };
  clarityEvent("upload_picker_cancel", tags);
  sentryEvent("upload_picker_cancel", tags, "info");
};

/** Upload did not succeed. No filename or other personal data. */
export const trackUploadFailureEvent = (docType: string, code: string): void => {
  const tags = {
    upload_doc_type: safeDocType(docType),
    upload_error_code: safeErrorCode(code),
  };
  clarityEvent("upload_failure", tags);
  sentryEvent("upload_failure", tags, "warning");
};
