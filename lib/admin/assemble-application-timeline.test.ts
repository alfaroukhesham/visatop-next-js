import { describe, expect, it } from "vitest";
import { APPLY_FUNNEL_EVENTS } from "@/lib/analytics/apply-funnel";
import { FUNNEL_CHECKOUT_CREATED } from "@/lib/analytics/funnel-event-names";
import {
  CHECKOUT_LIFECYCLE_EVENTS,
  assembleApplicationTimeline,
  type TAssembleApplicationTimelineInput,
} from "@/lib/admin/assemble-application-timeline";

const at = (iso: string) => new Date(iso);

const baseInput = (): TAssembleApplicationTimelineInput => ({
  applications: [
    {
      id: "app-1",
      travelerIndex: 0,
      travelerRole: "primary",
      createdAt: at("2026-11-05T10:00:00.000Z"),
      updatedAt: at("2026-11-05T10:00:00.000Z"),
    },
  ],
  partyUpdatedAt: null,
  documents: [],
  extractions: [],
  payments: [],
  quotes: [],
  paymentEvents: [],
  emails: [],
  funnelEvents: [],
});

describe("assembleApplicationTimeline", () => {
  it("orders milestones chronologically and labels details as last saved", () => {
    const items = assembleApplicationTimeline({
      ...baseInput(),
      applications: [
        {
          id: "app-1",
          travelerIndex: 0,
          travelerRole: "primary",
          createdAt: at("2026-11-05T10:00:00.000Z"),
          updatedAt: at("2026-11-05T10:12:00.000Z"),
        },
      ],
      documents: [
        {
          id: "doc-pass",
          applicationId: "app-1",
          documentType: "passport_copy",
          status: "retained",
          createdAt: at("2026-11-05T10:02:00.000Z"),
        },
      ],
      extractions: [
        {
          id: "ocr-1",
          applicationId: "app-1",
          documentType: "passport_copy",
          status: "succeeded",
          startedAt: at("2026-11-05T10:02:10.000Z"),
          finishedAt: at("2026-11-05T10:02:18.000Z"),
        },
      ],
    });

    expect(items.map((item) => item.title)).toEqual([
      "Application created",
      "Passport copy uploaded",
      "Passport OCR started",
      "Passport OCR finished (Succeeded)",
      "Details last saved",
    ]);
    expect(items[0]?.at.toISOString()).toBe("2026-11-05T10:00:00.000Z");
    expect(items.at(-1)?.detail).toMatch(/last saved/i);
  });

  it("skips details last saved when updatedAt is the create timestamp", () => {
    const items = assembleApplicationTimeline(baseInput());
    expect(items.map((item) => item.title)).toEqual(["Application created"]);
  });

  it("shows checkout, locked quote, webhook, email, and checkout lifecycle events", () => {
    const items = assembleApplicationTimeline({
      ...baseInput(),
      payments: [
        {
          id: "pay-1",
          provider: "stripe",
          status: "checkout_created",
          amount: BigInt(18000),
          currency: "USD",
          createdAt: at("2026-11-05T10:20:00.000Z"),
        },
      ],
      quotes: [
        {
          id: "quote-1",
          currency: "USD",
          totalAmount: BigInt(18000),
          lockedAt: at("2026-11-05T10:20:00.000Z"),
          createdAt: at("2026-11-05T10:19:50.000Z"),
        },
      ],
      paymentEvents: [
        {
          id: "pe-1",
          type: "checkout.session.completed",
          status: "paid",
          receivedAt: at("2026-11-05T10:22:00.000Z"),
        },
      ],
      emails: [
        {
          id: "em-1",
          kind: "payment_receipt",
          createdAt: at("2026-11-05T10:22:10.000Z"),
        },
      ],
      funnelEvents: [
        {
          id: "fe-1",
          applicationId: "app-1",
          eventName: CHECKOUT_LIFECYCLE_EVENTS.paymentPageLoaded,
          occurredAt: at("2026-11-05T10:18:00.000Z"),
          metadata: null,
        },
        {
          id: "fe-2",
          applicationId: "app-1",
          eventName: CHECKOUT_LIFECYCLE_EVENTS.checkoutHidden,
          occurredAt: at("2026-11-05T10:21:00.000Z"),
          metadata: { input_started: true },
        },
      ],
    });

    const titles = items.map((item) => item.title);
    expect(titles).toContain("Payment page loaded");
    expect(titles).toContain("Checkout created");
    expect(titles).toContain("Quote locked");
    expect(titles).toContain("Payment webhook received");
    expect(titles).toContain("Email sent");
    expect(titles).toContain("Checkout tab hidden");
    const checkout = items.find((item) => item.title === "Checkout created");
    expect(checkout?.detail).toBe("Stripe · $180.00 · Checkout created");
    expect(checkout?.detail).not.toMatch(/USD/);
    const quote = items.find((item) => item.title === "Quote locked");
    expect(quote?.detail).toBe("$180.00");
    expect(quote?.detail).not.toMatch(/USD/);
    const webhook = items.find((item) => item.title === "Payment webhook received");
    expect(webhook?.detail).toMatch(/Paid/);
    const email = items.find((item) => item.title === "Email sent");
    expect(email?.detail).toBe("Payment receipt");
    const hidden = items.find((item) => item.title === "Checkout tab hidden");
    expect(hidden?.detail).toBe("Input started");
  });

  it("deduplicates overlapping funnel milestones already covered by first-party rows", () => {
    const items = assembleApplicationTimeline({
      ...baseInput(),
      documents: [
        {
          id: "doc-pass",
          applicationId: "app-1",
          documentType: "passport_copy",
          status: "retained",
          createdAt: at("2026-11-05T10:02:00.000Z"),
        },
        {
          id: "doc-photo",
          applicationId: "app-1",
          documentType: "personal_photo",
          status: "retained",
          createdAt: at("2026-11-05T10:03:00.000Z"),
        },
      ],
      payments: [
        {
          id: "pay-1",
          provider: "stripe",
          status: "paid",
          amount: BigInt(18000),
          currency: "USD",
          createdAt: at("2026-11-05T10:20:00.000Z"),
        },
      ],
      funnelEvents: [
        {
          id: "fe-start",
          applicationId: "app-1",
          eventName: APPLY_FUNNEL_EVENTS.applicationStarted,
          occurredAt: at("2026-11-05T10:00:01.000Z"),
          metadata: null,
        },
        {
          id: "fe-pass",
          applicationId: "app-1",
          eventName: APPLY_FUNNEL_EVENTS.passportUploadSucceeded,
          occurredAt: at("2026-11-05T10:02:01.000Z"),
          metadata: null,
        },
        {
          id: "fe-photo",
          applicationId: "app-1",
          eventName: APPLY_FUNNEL_EVENTS.photoUploaded,
          occurredAt: at("2026-11-05T10:03:01.000Z"),
          metadata: null,
        },
        {
          id: "fe-checkout",
          applicationId: "app-1",
          eventName: FUNNEL_CHECKOUT_CREATED,
          occurredAt: at("2026-11-05T10:20:01.000Z"),
          metadata: null,
        },
        {
          id: "fe-view",
          applicationId: "app-1",
          eventName: APPLY_FUNNEL_EVENTS.checkoutViewed,
          occurredAt: at("2026-11-05T10:18:00.000Z"),
          metadata: null,
        },
      ],
    });

    const titles = items.map((item) => item.title);
    expect(titles.filter((title) => title === "Application created")).toHaveLength(1);
    expect(titles.filter((title) => /passport/i.test(title) && /upload/i.test(title))).toHaveLength(1);
    expect(titles.filter((title) => /photo/i.test(title) && /upload/i.test(title))).toHaveLength(1);
    expect(titles.filter((title) => title === "Checkout created")).toHaveLength(1);
    expect(titles).toContain("Checkout viewed");
  });

  it("labels traveller milestones when the party has more than one applicant", () => {
    const items = assembleApplicationTimeline({
      ...baseInput(),
      applications: [
        {
          id: "app-1",
          travelerIndex: 0,
          travelerRole: "primary",
          createdAt: at("2026-11-05T10:00:00.000Z"),
          updatedAt: at("2026-11-05T10:00:00.000Z"),
        },
        {
          id: "app-2",
          travelerIndex: 1,
          travelerRole: "additional",
          createdAt: at("2026-11-05T10:01:00.000Z"),
          updatedAt: at("2026-11-05T10:08:00.000Z"),
        },
      ],
      documents: [
        {
          id: "doc-2",
          applicationId: "app-2",
          documentType: "passport_copy",
          status: "retained",
          createdAt: at("2026-11-05T10:04:00.000Z"),
        },
      ],
    });

    const created = items.filter((item) => item.title === "Application created");
    expect(created).toHaveLength(2);
    expect(created[1]?.travellerLabel).toBe("Traveller 2");
    const passport = items.find((item) => item.title === "Passport copy uploaded");
    expect(passport?.travellerLabel).toBe("Traveller 2");
    const saved = items.find((item) => item.title === "Details last saved");
    expect(saved?.travellerLabel).toBe("Traveller 2");
  });

  it("omits deleted documents and never includes PII fields in details", () => {
    const items = assembleApplicationTimeline({
      ...baseInput(),
      documents: [
        {
          id: "doc-del",
          applicationId: "app-1",
          documentType: "passport_copy",
          status: "deleted",
          createdAt: at("2026-11-05T10:02:00.000Z"),
        },
      ],
    });
    expect(items.some((item) => item.title === "Passport copy uploaded")).toBe(false);
    for (const item of items) {
      expect(item.detail ?? "").not.toMatch(/passportNumber|fullName|@/);
    }
  });

  it("does not repeat the finished OCR status as a detail line", () => {
    const items = assembleApplicationTimeline({
      ...baseInput(),
      extractions: [
        {
          id: "ocr-1",
          applicationId: "app-1",
          documentType: "passport_copy",
          status: "succeeded",
          startedAt: at("2026-11-05T10:02:10.000Z"),
          finishedAt: at("2026-11-05T10:02:18.000Z"),
        },
      ],
    });
    const finished = items.find((item) => item.title.startsWith("Passport OCR finished"));
    expect(finished?.title).toBe("Passport OCR finished (Succeeded)");
    expect(finished?.detail).toBeNull();
    expect(finished?.tone).toBe("default");
  });

  it("emits one mutually exclusive input label on checkout_hidden rows", () => {
    const started = assembleApplicationTimeline({
      ...baseInput(),
      funnelEvents: [
        {
          id: "fe-hidden-started",
          applicationId: "app-1",
          eventName: CHECKOUT_LIFECYCLE_EVENTS.checkoutHidden,
          occurredAt: at("2026-11-05T10:21:00.000Z"),
          metadata: { input_started: true, inputStarted: false },
        },
      ],
    });
    const startedDetail = started.find((item) => item.title === "Checkout tab hidden")?.detail ?? "";
    expect(startedDetail).toContain("Input started");
    expect(startedDetail).not.toContain("No input yet");

    const idle = assembleApplicationTimeline({
      ...baseInput(),
      funnelEvents: [
        {
          id: "fe-hidden-idle",
          applicationId: "app-1",
          eventName: CHECKOUT_LIFECYCLE_EVENTS.checkoutHidden,
          occurredAt: at("2026-11-05T10:21:00.000Z"),
          metadata: { input_started: false },
        },
      ],
    });
    const idleDetail = idle.find((item) => item.title === "Checkout tab hidden")?.detail ?? "";
    expect(idleDetail).toContain("No input yet");
    expect(idleDetail).not.toContain("Input started");
  });

  it("maps machine strings to human-readable labels and marks failure rows as alerts", () => {
    const items = assembleApplicationTimeline({
      ...baseInput(),
      documents: [
        {
          id: "doc-rejected",
          applicationId: "app-1",
          documentType: "passport_copy",
          status: "rejected",
          createdAt: at("2026-11-05T10:02:00.000Z"),
        },
      ],
      extractions: [
        {
          id: "ocr-manual",
          applicationId: "app-1",
          documentType: "passport_copy",
          status: "needs_manual",
          startedAt: at("2026-11-05T10:02:10.000Z"),
          finishedAt: at("2026-11-05T10:02:18.000Z"),
        },
        {
          id: "ocr-blocked",
          applicationId: "app-1",
          documentType: "personal_photo",
          status: "blocked_invalid_doc",
          startedAt: at("2026-11-05T10:03:10.000Z"),
          finishedAt: at("2026-11-05T10:03:18.000Z"),
        },
      ],
      payments: [
        {
          id: "pay-fail",
          provider: "stripe",
          status: "failed",
          amount: BigInt(18000),
          currency: "USD",
          createdAt: at("2026-11-05T10:20:00.000Z"),
        },
      ],
      paymentEvents: [
        {
          id: "pe-fail",
          type: "charge.failed",
          status: "failed",
          receivedAt: at("2026-11-05T10:22:00.000Z"),
        },
      ],
      funnelEvents: [
        {
          id: "fe-upload-fail",
          applicationId: "app-1",
          eventName: APPLY_FUNNEL_EVENTS.passportUploadFailed,
          occurredAt: at("2026-11-05T10:04:00.000Z"),
          metadata: { reason: "file_too_large" },
        },
        {
          id: "fe-hidden",
          applicationId: "app-1",
          eventName: CHECKOUT_LIFECYCLE_EVENTS.checkoutHidden,
          occurredAt: at("2026-11-05T10:21:00.000Z"),
          metadata: {
            payment_method_type: "apple_pay",
            exit_reason: "pagehide",
            input_started: true,
          },
        },
        {
          id: "fe-left",
          applicationId: "app-1",
          eventName: CHECKOUT_LIFECYCLE_EVENTS.checkoutLeft,
          occurredAt: at("2026-11-05T10:21:30.000Z"),
          metadata: { exit_reason: "route_change", payment_method_type: "google_pay" },
        },
      ],
    });

    expect(items.find((item) => item.title === "Passport copy uploaded")).toMatchObject({
      detail: "Rejected",
      tone: "alert",
    });
    expect(items.find((item) => item.title === "Passport OCR finished (Needs manual review)")).toMatchObject({
      detail: null,
      tone: "alert",
    });
    expect(
      items.find((item) => item.title === "Personal photo extraction finished (Blocked: invalid document)"),
    ).toMatchObject({
      detail: null,
      tone: "alert",
    });
    expect(items.find((item) => item.title === "Checkout created")).toMatchObject({
      detail: "Stripe · $180.00 · Failed",
      tone: "alert",
    });
    expect(items.find((item) => item.title === "Payment webhook received")).toMatchObject({
      tone: "alert",
    });
    expect(items.find((item) => item.title === "Passport upload failed")).toMatchObject({
      detail: "File too large",
      tone: "alert",
    });
    expect(items.find((item) => item.title === "Checkout tab hidden")?.detail).toBe(
      "Apple Pay · Input started · Tab closed",
    );
    expect(items.find((item) => item.title === "Checkout left")?.detail).toBe(
      "Google Pay · Left checkout",
    );
    expect(items.find((item) => item.title === "Application created")?.tone).toBe("default");
  });
});
