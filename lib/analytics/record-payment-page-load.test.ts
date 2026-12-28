import { describe, expect, it, vi } from "vitest";
import { CHECKOUT_LIFECYCLE_EVENTS } from "@/lib/analytics/checkout-lifecycle-events";
import { recordPaymentPageLoad } from "@/lib/analytics/record-payment-page-load";

const sqlText = (node: unknown): string => {
  if (node == null) return "";
  if (typeof node === "string" || typeof node === "number" || typeof node === "boolean") {
    return String(node);
  }
  if (Array.isArray(node)) return node.map(sqlText).join(" ");
  if (typeof node === "object") {
    const rec = node as Record<string, unknown>;
    return [rec.queryChunks, rec.value, rec.name, rec.sql, rec.decoder, rec.encoder]
      .map(sqlText)
      .join(" ");
  }
  return "";
};

describe("recordPaymentPageLoad", () => {
  it("records payment_page_loaded on the first unpaid payment-page render", async () => {
    const record = vi.fn(async () => ({ stored: true, reason: "stored" as const }));
    const tx = {
      select: vi.fn(() => ({
        from: () => ({
          where: () => ({
            limit: async () => [],
          }),
        }),
      })),
    };

    const result = await recordPaymentPageLoad(tx as never, {
      applicationId: "app-1",
      nationalityCode: "IN",
      serviceId: "svc-1",
      countryCode: "AE",
      deviceType: "desktop",
      record,
    });

    expect(result.eventName).toBe(CHECKOUT_LIFECYCLE_EVENTS.paymentPageLoaded);
    expect(record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        eventName: "payment_page_loaded",
        applicationId: "app-1",
        source: "server",
        nationalityCode: "IN",
        serviceId: "svc-1",
      }),
    );
  });

  it("records payment_page_reopened when a loaded event already exists", async () => {
    const record = vi.fn(async () => ({ stored: true, reason: "stored" as const }));
    const tx = {
      select: vi.fn(() => ({
        from: () => ({
          where: () => ({
            limit: async () => [{ eventId: "server:app-1:payment_page_loaded" }],
          }),
        }),
      })),
    };

    const result = await recordPaymentPageLoad(tx as never, {
      applicationId: "app-1",
      nationalityCode: "IN",
      serviceId: "svc-1",
      record,
    });

    expect(result.eventName).toBe(CHECKOUT_LIFECYCLE_EVENTS.paymentPageReopened);
    expect(record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        eventName: "payment_page_reopened",
        applicationId: "app-1",
        source: "server",
      }),
    );
    const eventId = record.mock.calls[0]?.[1]?.eventId as string;
    expect(eventId).not.toBe("server:app-1:payment_page_reopened");
  });

  it("looks up prior loads only from server-sourced payment_page_loaded rows", async () => {
    const record = vi.fn(async () => ({ stored: true, reason: "stored" as const }));
    let whereClause: unknown;
    const tx = {
      select: vi.fn(() => ({
        from: () => ({
          where: (clause: unknown) => {
            whereClause = clause;
            return {
              limit: async () => [],
            };
          },
        }),
      })),
    };

    await recordPaymentPageLoad(tx as never, {
      applicationId: "app-1",
      record,
    });

    expect(sqlText(whereClause)).toMatch(/server/);
    expect(record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        eventName: CHECKOUT_LIFECYCLE_EVENTS.paymentPageLoaded,
        source: "server",
      }),
    );
  });
});
