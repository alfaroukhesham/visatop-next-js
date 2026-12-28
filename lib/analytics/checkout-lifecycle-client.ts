"use client";

import { apiHref } from "@/lib/app-href";
import { isAnalyticsExcludedPath } from "@/lib/analytics/excluded-paths";
import { CHECKOUT_LIFECYCLE_EVENTS } from "@/lib/analytics/checkout-lifecycle-events";
import { isPersistableFunnelEvent } from "@/lib/analytics/funnel-event-names";
import { getOrCreateAnalyticsSessionId } from "@/lib/analytics/funnel-beacon-client";
import {
  sanitizeCheckoutDurationSeconds,
  sanitizeCheckoutPaymentMethodType,
  type TCheckoutExitReason,
  type TCheckoutPaymentMethodType,
} from "@/lib/analytics/checkout-lifecycle-metadata";

type TCheckoutLifecycleState = {
  startedAtMs: number;
  inputStarted: boolean;
  formCompleted: boolean;
  submitted: boolean;
  paymentMethodType: TCheckoutPaymentMethodType | null;
  exitSent: boolean;
  hiddenReturnedPairs: number;
  tabHidden: boolean;
};

/** Cap ordinary tab switching so hidden/returned beacons cannot flood the table. */
export const CHECKOUT_HIDDEN_RETURNED_PAIR_CAP = 10;

const freshState = (): TCheckoutLifecycleState => ({
  startedAtMs: Date.now(),
  inputStarted: false,
  formCompleted: false,
  submitted: false,
  paymentMethodType: null,
  exitSent: false,
  hiddenReturnedPairs: 0,
  tabHidden: false,
});

let state = freshState();

const randomId = (): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sid_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
};

export const resetCheckoutLifecycleForTests = (): void => {
  state = freshState();
};

export const beginCheckoutLifecycle = (): void => {
  state = freshState();
};

export const checkoutLifecycleSnapshot = () => ({
  inputStarted: state.inputStarted,
  formCompleted: state.formCompleted,
  submitted: state.submitted,
  paymentMethodType: state.paymentMethodType,
  durationSeconds: Math.max(0, Math.round((Date.now() - state.startedAtMs) / 1000)),
});

export const markCheckoutInputStarted = (paymentMethodType?: string | null): void => {
  state.inputStarted = true;
  const sanitized = sanitizeCheckoutPaymentMethodType(paymentMethodType);
  if (sanitized) state.paymentMethodType = sanitized;
};

export const markCheckoutFormCompleted = (): void => {
  state.formCompleted = true;
  state.inputStarted = true;
};

export const markCheckoutPaymentSubmitted = (): void => {
  state.submitted = true;
};

export const clearCheckoutPaymentSubmitted = (): void => {
  state.submitted = false;
};

/** bfcache restore: a later close must still be able to emit checkout_closed once. */
export const resumeCheckoutLifecycleAfterBfcache = (): void => {
  state.exitSent = false;
};

export const shouldEmitCheckoutExit = (): boolean => !state.submitted && !state.exitSent;

export const markCheckoutExitSent = (): void => {
  state.exitSent = true;
};

export type TCheckoutLifecycleSendParams = {
  applicationId: string;
  durationSeconds?: number;
  persisted?: boolean;
  reason?: TCheckoutExitReason;
  paymentMethodType?: string | null;
};

/**
 * First-party checkout beacon. Matches existing funnel ingest: no Do Not Track gate.
 * Never includes card data, passport fields, or other PII.
 */
export const sendCheckoutLifecycleEvent = (
  eventName: string,
  params: TCheckoutLifecycleSendParams,
  options?: { unload?: boolean },
): void => {
  if (typeof window === "undefined") return;
  if (isAnalyticsExcludedPath(window.location.pathname)) return;
  if (!isPersistableFunnelEvent(eventName)) return;
  const snapshot = checkoutLifecycleSnapshot();
  const durationSeconds =
    sanitizeCheckoutDurationSeconds(params.durationSeconds) ?? snapshot.durationSeconds;
  const paymentMethodType =
    sanitizeCheckoutPaymentMethodType(params.paymentMethodType) ?? snapshot.paymentMethodType;
  const body = {
    eventId: randomId(),
    eventName,
    sessionId: getOrCreateAnalyticsSessionId(),
    applicationId: params.applicationId,
    durationSeconds,
    inputStarted: snapshot.inputStarted,
    formCompleted: snapshot.formCompleted,
    persisted: params.persisted,
    reason: params.reason,
    paymentMethodType: paymentMethodType ?? undefined,
  };
  const payload = JSON.stringify(body);
  const url = apiHref("analytics/events");
  try {
    if (options?.unload && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([payload], { type: "application/json" });
      if (navigator.sendBeacon(url, blob)) return;
    }
    void fetch(url, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      credentials: "include",
      keepalive: true,
      body: payload,
    }).catch(() => undefined);
  } catch {
    /* ignore */
  }
};

export const sendCheckoutHiddenOrReturned = (
  applicationId: string,
  hidden: boolean,
): void => {
  if (state.submitted) return;
  if (hidden) {
    if (state.tabHidden) return;
    if (state.hiddenReturnedPairs >= CHECKOUT_HIDDEN_RETURNED_PAIR_CAP) return;
    state.hiddenReturnedPairs += 1;
    state.tabHidden = true;
  } else {
    if (!state.tabHidden) return;
    state.tabHidden = false;
  }
  sendCheckoutLifecycleEvent(
    hidden ? CHECKOUT_LIFECYCLE_EVENTS.checkoutHidden : CHECKOUT_LIFECYCLE_EVENTS.checkoutReturned,
    { applicationId },
  );
};

export const sendCheckoutExit = (
  applicationId: string,
  input: { persisted: boolean; reason: TCheckoutExitReason },
): void => {
  if (!shouldEmitCheckoutExit()) return;
  markCheckoutExitSent();
  const eventName = input.persisted
    ? CHECKOUT_LIFECYCLE_EVENTS.checkoutLeft
    : input.reason === "route_change"
      ? CHECKOUT_LIFECYCLE_EVENTS.checkoutLeft
      : CHECKOUT_LIFECYCLE_EVENTS.checkoutClosed;
  sendCheckoutLifecycleEvent(
    eventName,
    {
      applicationId,
      persisted: input.persisted,
      reason: input.reason,
    },
    { unload: input.reason === "pagehide" },
  );
};
