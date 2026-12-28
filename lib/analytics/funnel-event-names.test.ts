import { describe, expect, it } from "vitest";
import { APPLY_FUNNEL_EVENTS } from "@/lib/analytics/apply-funnel";
import { GUEST_LINK_EVENTS } from "@/lib/analytics/guest-link-events";
import {
  FUNNEL_CHECKOUT_CREATED,
  isPersistableFunnelEvent,
  parseBeaconPayload,
  paymentSucceededDedupEventId,
  serverFunnelEventId,
  shouldSkipClientFunnelPersist,
} from "@/lib/analytics/funnel-event-names";

describe("isPersistableFunnelEvent", () => {
  it("allows apply funnel names except purchase", () => {
    expect(isPersistableFunnelEvent(APPLY_FUNNEL_EVENTS.visaListViewed)).toBe(true);
    expect(isPersistableFunnelEvent(APPLY_FUNNEL_EVENTS.purchase)).toBe(false);
    expect(isPersistableFunnelEvent("page_view")).toBe(false);
    expect(isPersistableFunnelEvent("document_upload_failed")).toBe(true);
    expect(isPersistableFunnelEvent("document_upload_cancelled")).toBe(true);
    expect(isPersistableFunnelEvent(FUNNEL_CHECKOUT_CREATED)).toBe(true);
    expect(isPersistableFunnelEvent("widget_rendered")).toBe(true);
    expect(isPersistableFunnelEvent("widget_timeout")).toBe(true);
    expect(isPersistableFunnelEvent("widget_launch_failed")).toBe(true);
    expect(isPersistableFunnelEvent("script_failed")).toBe(true);
    expect(isPersistableFunnelEvent(GUEST_LINK_EVENTS.submittedView)).toBe(true);
    expect(isPersistableFunnelEvent("payment_page_loaded")).toBe(true);
    expect(isPersistableFunnelEvent("checkout_closed")).toBe(true);
  });
});

describe("shouldSkipClientFunnelPersist", () => {
  it("skips client visa_selected because server create is the source of truth", () => {
    expect(shouldSkipClientFunnelPersist(APPLY_FUNNEL_EVENTS.visaSelected)).toBe(true);
    expect(shouldSkipClientFunnelPersist(APPLY_FUNNEL_EVENTS.visaListViewed)).toBe(false);
  });

  it("skips client payment_page_loaded and payment_page_reopened because the server records them", () => {
    expect(shouldSkipClientFunnelPersist("payment_page_loaded")).toBe(true);
    expect(shouldSkipClientFunnelPersist("payment_page_reopened")).toBe(true);
    expect(shouldSkipClientFunnelPersist("checkout_closed")).toBe(false);
  });
});

describe("parseBeaconPayload", () => {
  it("accepts an allowlisted event without PII fields", () => {
    const parsed = parseBeaconPayload({
      eventId: "11111111-1111-4111-8111-111111111111",
      eventName: "visa_list_viewed",
      sessionId: "22222222-2222-4222-8222-222222222222",
      applicationId: "app-1",
      nationalityCode: "IN",
      serviceId: "svc-1",
    });
    expect(parsed.ok).toBe(true);
  });

  it("keeps upload failure fields on document_upload_failed", () => {
    const parsed = parseBeaconPayload({
      eventId: "11111111-1111-4111-8111-111111111111",
      eventName: "document_upload_failed",
      sessionId: "22222222-2222-4222-8222-222222222222",
      applicationId: "app-1",
      errorCode: "TIMEOUT",
      httpStatus: 0,
      reason: "timeout",
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data).toMatchObject({
      eventId: "11111111-1111-4111-8111-111111111111",
      eventName: "document_upload_failed",
      sessionId: "22222222-2222-4222-8222-222222222222",
      applicationId: "app-1",
      errorCode: "TIMEOUT",
      reason: "timeout",
    });
    expect(parsed.data.httpStatus).toBeUndefined();
  });

  it("accepts session_auth failureReason for 403 resume-session rejects", () => {
    const parsed = parseBeaconPayload({
      eventId: "11111111-1111-4111-8111-111111111111",
      eventName: "passport_upload_failed",
      sessionId: "22222222-2222-4222-8222-222222222222",
      applicationId: "app-1",
      failureReason: "session_auth",
      errorCode: "FORBIDDEN",
      httpStatus: 403,
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.failureReason).toBe("session_auth");
    expect(parsed.data.errorCode).toBe("FORBIDDEN");
    expect(parsed.data.httpStatus).toBe(403);
  });

  it("keeps cancel reason on document_upload_cancelled", () => {
    const parsed = parseBeaconPayload({
      eventId: "11111111-1111-4111-8111-111111111111",
      eventName: "document_upload_cancelled",
      sessionId: "22222222-2222-4222-8222-222222222222",
      applicationId: "app-1",
      errorCode: "CANCELLED",
      reason: "cancelled",
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.errorCode).toBe("CANCELLED");
    expect(parsed.data.reason).toBe("cancelled");
  });

  it("rejects file names on funnel beacons", () => {
    expect(
      parseBeaconPayload({
        eventId: "11111111-1111-4111-8111-111111111111",
        eventName: "document_upload_failed",
        sessionId: "22222222-2222-4222-8222-222222222222",
        originalFilename: "IMG_1234.HEIC",
      }).ok,
    ).toBe(false);
  });

  it("keeps checkout widget context on widget_rendered", () => {
    const parsed = parseBeaconPayload({
      eventId: "11111111-1111-4111-8111-111111111111",
      eventName: "widget_rendered",
      sessionId: "22222222-2222-4222-8222-222222222222",
      applicationId: "app-1",
      provider: "fincra",
      inAppBrowser: "google",
      checkoutPath: "inline",
      elapsedMs: 840,
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data).toMatchObject({
      eventName: "widget_rendered",
      applicationId: "app-1",
      provider: "fincra",
      inAppBrowser: "google",
      checkoutPath: "inline",
      elapsedMs: 840,
    });
  });

  it("drops checkout context that is not on the allowlist", () => {
    const parsed = parseBeaconPayload({
      eventId: "11111111-1111-4111-8111-111111111111",
      eventName: "widget_timeout",
      sessionId: "22222222-2222-4222-8222-222222222222",
      applicationId: "app-1",
      provider: "stripe",
      inAppBrowser: "secret@mail.com",
      checkoutPath: "popup",
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.provider).toBeUndefined();
    expect(parsed.data.inAppBrowser).toBeUndefined();
    expect(parsed.data.checkoutPath).toBeUndefined();
  });

  it("keeps non-PII checkout lifecycle fields and drops card numbers as method types", () => {
    const parsed = parseBeaconPayload({
      eventId: "11111111-1111-4111-8111-111111111111",
      eventName: "checkout_closed",
      sessionId: "22222222-2222-4222-8222-222222222222",
      applicationId: "app-1",
      durationSeconds: 18,
      inputStarted: true,
      formCompleted: false,
      persisted: false,
      reason: "pagehide",
      paymentMethodType: "card",
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data).toMatchObject({
      eventName: "checkout_closed",
      durationSeconds: 18,
      inputStarted: true,
      formCompleted: false,
      persisted: false,
      exitReason: "pagehide",
      paymentMethodType: "card",
    });
    const pan = parseBeaconPayload({
      eventId: "11111111-1111-4111-8111-111111111111",
      eventName: "payment_input_started",
      sessionId: "22222222-2222-4222-8222-222222222222",
      applicationId: "app-1",
      paymentMethodType: "4242424242424242",
    });
    expect(pan.ok).toBe(true);
    if (!pan.ok) return;
    expect(pan.data.paymentMethodType).toBeUndefined();
  });

  it("rejects card-number keys on funnel beacons", () => {
    expect(
      parseBeaconPayload({
        eventId: "11111111-1111-4111-8111-111111111111",
        eventName: "payment_input_started",
        sessionId: "22222222-2222-4222-8222-222222222222",
        cardNumber: "4242424242424242",
      }).ok,
    ).toBe(false);
  });

  it("rejects unknown events and emails", () => {
    expect(
      parseBeaconPayload({
        eventId: "11111111-1111-4111-8111-111111111111",
        eventName: "page_view",
        sessionId: "22222222-2222-4222-8222-222222222222",
      }).ok,
    ).toBe(false);
    expect(
      parseBeaconPayload({
        eventId: "11111111-1111-4111-8111-111111111111",
        eventName: "visa_list_viewed",
        sessionId: "22222222-2222-4222-8222-222222222222",
        email: "a@b.co",
      }).ok,
    ).toBe(false);
  });
});

describe("serverFunnelEventId", () => {
  it("is deterministic per application and event", () => {
    expect(serverFunnelEventId("app-1", "payment_succeeded")).toBe(
      "server:app-1:payment_succeeded",
    );
  });
});

describe("paymentSucceededDedupEventId", () => {
  it("keys one payment_succeeded row on the application id", () => {
    expect(paymentSucceededDedupEventId("app-1")).toBe("payment_succeeded:app-1");
  });
});
