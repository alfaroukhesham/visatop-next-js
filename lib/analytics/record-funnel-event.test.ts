import { beforeEach, describe, expect, it, vi } from "vitest";
import { APPLY_FUNNEL_EVENTS } from "@/lib/analytics/apply-funnel";
import { paymentSucceededDedupEventId } from "@/lib/analytics/funnel-event-names";
import { analyticsFunnelEvent, paymentSucceededApplicationUniqueWhere } from "@/lib/db/schema";
import { recordFunnelEvent } from "./record-funnel-event";

const input = {
  eventId: "server:app-1:passport_uploaded",
  eventName: APPLY_FUNNEL_EVENTS.passportUploaded,
  sessionId: "server:app-1",
  applicationId: "app-1",
  source: "server" as const,
};

const makeTx = (opts?: {
  onConflictRows?: Array<{ eventId: string }>;
  onConflictThrow?: unknown;
}) => {
  const onConflictDoNothing = vi.fn(() => {
    if (opts?.onConflictThrow) {
      return {
        returning: async () => {
          throw opts.onConflictThrow;
        },
      };
    }
    return {
      returning: async () => opts?.onConflictRows ?? [{ eventId: input.eventId }],
    };
  });

  const valuesResult = {
    then(resolve: (value: unknown) => unknown) {
      return Promise.resolve(resolve("awaited-without-on-conflict"));
    },
    onConflictDoNothing,
  };

  const inner = {
    insert: vi.fn(() => ({
      values: vi.fn(() => valuesResult),
    })),
  };

  const transaction = vi.fn(async (fn: (sp: typeof inner) => Promise<unknown>) => fn(inner));

  return {
    tx: { transaction, insert: inner.insert },
    inner,
    onConflictDoNothing,
    transaction,
  };
};

describe("recordFunnelEvent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls onConflictDoNothing even when the insert builder is thenable", async () => {
    const { tx, onConflictDoNothing } = makeTx();
    const result = await recordFunnelEvent(tx as never, input);
    expect(onConflictDoNothing).toHaveBeenCalledWith({
      target: analyticsFunnelEvent.eventId,
    });
    expect(result).toEqual({ stored: true, reason: "stored" });
  });

  it("runs the insert inside a nested transaction (savepoint)", async () => {
    const { tx, transaction } = makeTx();
    await recordFunnelEvent(tx as never, input);
    expect(transaction).toHaveBeenCalledTimes(1);
  });

  it("returns duplicate when onConflictDoNothing inserts no row", async () => {
    const { tx } = makeTx({ onConflictRows: [] });
    const result = await recordFunnelEvent(tx as never, input);
    expect(result).toEqual({ stored: false, reason: "duplicate" });
  });

  it("returns duplicate when the savepoint insert raises unique_violation", async () => {
    const uniqueErr = Object.assign(new Error("duplicate key value"), { code: "23505" });
    const { tx } = makeTx({ onConflictThrow: uniqueErr });
    const result = await recordFunnelEvent(tx as never, input);
    expect(result).toEqual({ stored: false, reason: "duplicate" });
  });

  it("retries with a null applicationId after a foreign-key violation", async () => {
    const fkErr = Object.assign(new Error("fk"), { code: "23503" });
    let attempts = 0;
    const onConflictDoNothing = vi.fn(() => ({
      returning: async () => {
        attempts += 1;
        if (attempts === 1) throw fkErr;
        return [{ eventId: input.eventId }];
      },
    }));
    const valuesResult = {
      then(resolve: (value: unknown) => unknown) {
        return Promise.resolve(resolve("awaited-without-on-conflict"));
      },
      onConflictDoNothing,
    };
    const inner = {
      insert: vi.fn(() => ({
        values: vi.fn(() => valuesResult),
      })),
    };
    const tx = {
      transaction: vi.fn(async (fn: (sp: typeof inner) => Promise<unknown>) => fn(inner)),
      insert: inner.insert,
    };
    const result = await recordFunnelEvent(tx as never, input);
    expect(result).toEqual({ stored: true, reason: "invalid_application" });
    expect(attempts).toBe(2);
  });

  it("stores upload failure fields on the funnel row metadata", async () => {
    const values = vi.fn(() => ({
      then(resolve: (value: unknown) => unknown) {
        return Promise.resolve(resolve("awaited-without-on-conflict"));
      },
      onConflictDoNothing: vi.fn(() => ({
        returning: async () => [{ eventId: "evt-fail-1" }],
      })),
    }));
    const inner = {
      insert: vi.fn(() => ({ values })),
    };
    const tx = {
      transaction: vi.fn(async (fn: (sp: typeof inner) => Promise<unknown>) => fn(inner)),
      insert: inner.insert,
    };
    const result = await recordFunnelEvent(tx as never, {
      eventId: "evt-fail-1",
      eventName: "document_upload_failed",
      sessionId: "sid-1",
      applicationId: "app-1",
      source: "client",
      errorCode: "PDF_NOT_SINGLE_PAGE",
      httpStatus: 400,
      reason: "upload_rejected",
    });
    expect(result).toEqual({ stored: true, reason: "stored" });
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: "document_upload_failed",
        applicationId: "app-1",
        metadata: {
          error_code: "PDF_NOT_SINGLE_PAGE",
          http_status: 400,
          reason: "upload_rejected",
        },
      }),
    );
  });

  it("stores checkout widget context on the funnel row metadata", async () => {
    const values = vi.fn(() => ({
      then(resolve: (value: unknown) => unknown) {
        return Promise.resolve(resolve("awaited-without-on-conflict"));
      },
      onConflictDoNothing: vi.fn(() => ({
        returning: async () => [{ eventId: "evt-widget-1" }],
      })),
    }));
    const inner = {
      insert: vi.fn(() => ({ values })),
    };
    const tx = {
      transaction: vi.fn(async (fn: (sp: typeof inner) => Promise<unknown>) => fn(inner)),
      insert: inner.insert,
    };
    const result = await recordFunnelEvent(tx as never, {
      eventId: "evt-widget-1",
      eventName: "widget_rendered",
      sessionId: "sid-1",
      applicationId: "app-1",
      source: "client",
      provider: "ziina",
      inAppBrowser: "android_webview",
      checkoutPath: "inline",
      elapsedMs: 1200,
    });
    expect(result).toEqual({ stored: true, reason: "stored" });
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: "widget_rendered",
        applicationId: "app-1",
        metadata: {
          provider: "ziina",
          in_app_browser: "android_webview",
          checkout_path: "inline",
          elapsed_ms: 1200,
        },
      }),
    );
  });

  it("does not persist client payment_page_loaded or payment_page_reopened beacons", async () => {
    const { tx, inner } = makeTx();
    const loaded = await recordFunnelEvent(tx as never, {
      eventId: "evt-client-loaded",
      eventName: "payment_page_loaded",
      sessionId: "sid-1",
      applicationId: "app-1",
      source: "client",
    });
    const reopened = await recordFunnelEvent(tx as never, {
      eventId: "evt-client-reopened",
      eventName: "payment_page_reopened",
      sessionId: "sid-1",
      applicationId: "app-1",
      source: "client",
    });
    expect(loaded).toEqual({ stored: false, reason: "skipped" });
    expect(reopened).toEqual({ stored: false, reason: "skipped" });
    expect(inner.insert).not.toHaveBeenCalled();
  });

  it("stores country and device, falling back country to nationality", async () => {
    const values = vi.fn(() => ({
      then(resolve: (value: unknown) => unknown) {
        return Promise.resolve(resolve("awaited-without-on-conflict"));
      },
      onConflictDoNothing: vi.fn(() => ({
        returning: async () => [{ eventId: "evt-geo-1" }],
      })),
    }));
    const inner = {
      insert: vi.fn(() => ({ values })),
    };
    const tx = {
      transaction: vi.fn(async (fn: (sp: typeof inner) => Promise<unknown>) => fn(inner)),
      insert: inner.insert,
    };
    await recordFunnelEvent(tx as never, {
      eventId: "evt-geo-1",
      eventName: APPLY_FUNNEL_EVENTS.visaListViewed,
      sessionId: "sid-1",
      nationalityCode: "IN",
      countryCode: null,
      deviceType: "mobile",
      source: "client",
    });
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        countryCode: "IN",
        deviceType: "mobile",
      }),
    );
  });
});

describe("payment_succeeded idempotency", () => {
  type TStoredEvent = {
    eventId: string;
    eventName: string;
    applicationId: string | null;
    sessionId: string;
  };

  const makeDedupTx = () => {
    const rows: TStoredEvent[] = [];
    const inner = {
      insert: vi.fn(() => ({
        values: (value: TStoredEvent) => ({
          then(resolve: (resolved: unknown) => unknown) {
            return Promise.resolve(resolve("awaited-without-on-conflict"));
          },
          onConflictDoNothing: (config?: { target?: unknown; where?: unknown }) => ({
            returning: async () => {
              const partialUnique =
                config?.target === analyticsFunnelEvent.applicationId &&
                config?.where === paymentSucceededApplicationUniqueWhere;
              const duplicateApplication =
                partialUnique &&
                rows.some(
                  (row) =>
                    row.eventName === APPLY_FUNNEL_EVENTS.paymentSucceeded &&
                    row.applicationId === value.applicationId,
                );
              if (duplicateApplication || rows.some((row) => row.eventId === value.eventId)) {
                return [];
              }
              rows.push(value);
              return [{ eventId: value.eventId }];
            },
          }),
        }),
      })),
    };
    const tx = {
      transaction: vi.fn(async (fn: (sp: typeof inner) => Promise<unknown>) => fn(inner)),
      insert: inner.insert,
    };
    return { tx, rows };
  };

  const send = (
    tx: ReturnType<typeof makeDedupTx>["tx"],
    ids: { eventId: string; sessionId: string },
  ) =>
    recordFunnelEvent(tx as never, {
      eventId: ids.eventId,
      eventName: APPLY_FUNNEL_EVENTS.paymentSucceeded,
      sessionId: ids.sessionId,
      applicationId: "app-1",
      source: "client",
    });

  it("stores one row when the same application is revisited", async () => {
    const { tx, rows } = makeDedupTx();
    const first = await send(tx, { eventId: "evt-visit-1", sessionId: "session-1" });
    const revisit = await send(tx, { eventId: "evt-visit-2", sessionId: "session-1" });
    expect(first).toEqual({ stored: true, reason: "stored" });
    expect(revisit).toEqual({ stored: false, reason: "duplicate" });
    expect(rows).toEqual([
      expect.objectContaining({
        eventId: paymentSucceededDedupEventId("app-1"),
        applicationId: "app-1",
        eventName: APPLY_FUNNEL_EVENTS.paymentSucceeded,
      }),
    ]);
  });

  it("stores one row when a second tab sends a new event id and session", async () => {
    const { tx, rows } = makeDedupTx();
    await send(tx, { eventId: "evt-tab-1", sessionId: "tab-1" });
    const secondTab = await send(tx, { eventId: "evt-tab-2", sessionId: "tab-2" });
    expect(secondTab).toEqual({ stored: false, reason: "duplicate" });
    expect(rows).toHaveLength(1);
  });

  it("stores one row when two payment_succeeded writes race", async () => {
    const { tx, rows } = makeDedupTx();
    const [left, right] = await Promise.all([
      send(tx, { eventId: "evt-race-1", sessionId: "tab-1" }),
      send(tx, { eventId: "evt-race-2", sessionId: "tab-2" }),
    ]);
    expect([left, right].filter((result) => result.reason === "stored")).toHaveLength(1);
    expect([left, right].filter((result) => result.reason === "duplicate")).toHaveLength(1);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.eventId).toBe(paymentSucceededDedupEventId("app-1"));
  });
});
