import { describe, expect, it } from "vitest";
import { APPLY_FUNNEL_EVENTS } from "@/lib/analytics/apply-funnel";
import {
  abandonedPaymentStatusSqlValue,
  lastPaidAt,
  paidApplicationIdsForCheckoutPayments,
  paidApplicationIdsInRange,
  paidKpiApplicationIds,
  paidRevenueMinorInRange,
  uniquePaidApplicationCount,
} from "@/lib/analytics/admin-analytics-volume";

describe("uniquePaidApplicationCount", () => {
  it("counts each paid traveller, not checkout payment rows", () => {
    expect(
      uniquePaidApplicationCount([
        { eventName: APPLY_FUNNEL_EVENTS.paymentSucceeded, applicationId: "a1" },
        { eventName: APPLY_FUNNEL_EVENTS.paymentSucceeded, applicationId: "a2" },
        { eventName: APPLY_FUNNEL_EVENTS.paymentSucceeded, applicationId: "a3" },
      ]),
    ).toBe(3);
  });

  it("counts duplicate payment_succeeded rows for one application once", () => {
    expect(
      uniquePaidApplicationCount([
        { eventName: APPLY_FUNNEL_EVENTS.paymentSucceeded, applicationId: "a1" },
        { eventName: APPLY_FUNNEL_EVENTS.paymentSucceeded, applicationId: "a1" },
      ]),
    ).toBe(1);
  });

  it("ignores rows without an application id", () => {
    expect(
      uniquePaidApplicationCount([
        { eventName: APPLY_FUNNEL_EVENTS.paymentSucceeded, applicationId: null },
        { eventName: APPLY_FUNNEL_EVENTS.visaSelected, applicationId: "a1" },
      ]),
    ).toBe(0);
  });
});

describe("paidApplicationIdsForCheckoutPayments", () => {
  it("counts party members from a checkout payment even with no funnel events", () => {
    const ids = paidApplicationIdsForCheckoutPayments(
      [
        { id: "primary", partyId: "party-1", paymentStatus: "paid" },
        { id: "child-a", partyId: "party-1", paymentStatus: "paid" },
        { id: "child-b", partyId: "party-1", paymentStatus: "paid" },
      ],
      [{ applicationId: "primary" }],
    );
    expect(ids).toHaveLength(3);
  });

  it("still counts a solo paid application with no party", () => {
    expect(
      paidApplicationIdsForCheckoutPayments(
        [{ id: "solo", partyId: null, paymentStatus: "paid" }],
        [{ applicationId: "solo" }],
      ),
    ).toEqual(["solo"]);
  });

  it("does not invent paid volume from funnel-less unpaid drafts", () => {
    expect(
      paidApplicationIdsForCheckoutPayments(
        [{ id: "draft", partyId: null, paymentStatus: "unpaid" }],
        [],
      ),
    ).toEqual([]);
  });
});

describe("paidKpiApplicationIds", () => {
  it("counts a historical paid application with no payment_succeeded event", () => {
    expect(
      paidKpiApplicationIds({
        checkoutPaidIds: ["legacy-paid"],
        paymentSucceededApplicationIds: [],
      }),
    ).toEqual(["legacy-paid"]);
  });

  it("counts payment_succeeded when the application row is not yet paid", () => {
    expect(
      paidKpiApplicationIds({
        checkoutPaidIds: [],
        paymentSucceededApplicationIds: ["funnel-paid"],
      }),
    ).toEqual(["funnel-paid"]);
  });

  it("does not double-count the same application from both sources", () => {
    expect(
      paidKpiApplicationIds({
        checkoutPaidIds: ["a1"],
        paymentSucceededApplicationIds: ["a1", null],
      }),
    ).toEqual(["a1"]);
  });
});

const paidOn27Nov = new Date("2026-11-27T05:28:00.000Z");
const revisitToday = new Date("2026-11-30T08:00:00.000Z");
const todayRange = {
  from: new Date("2026-11-30T00:00:00.000Z"),
  to: new Date("2026-12-01T00:00:00.000Z"),
};

describe("lastPaidAt", () => {
  it("stays on the paid payment time when a revisit writes a later payment_succeeded", () => {
    const at = lastPaidAt({
      applications: [
        { id: "app-1", partyId: null, updatedAt: revisitToday },
      ],
      payments: [{ applicationId: "app-1", status: "paid", updatedAt: paidOn27Nov }],
      paymentSucceeded: [
        { applicationId: "app-1", occurredAt: paidOn27Nov },
        { applicationId: "app-1", occurredAt: revisitToday },
      ],
    });
    expect(at).toEqual(paidOn27Nov);
  });

  it("uses the first payment_succeeded when no paid payment row exists, ignoring a later duplicate", () => {
    const first = new Date("2026-11-27T05:28:00.000Z");
    const at = lastPaidAt({
      applications: [{ id: "app-1", partyId: null, updatedAt: revisitToday }],
      payments: [],
      paymentSucceeded: [
        { applicationId: "app-1", occurredAt: revisitToday },
        { applicationId: "app-1", occurredAt: first },
      ],
    });
    expect(at).toEqual(first);
  });

  it("does not count an unpaid application that only has a failed payment", () => {
    const at = lastPaidAt({
      applications: [{ id: "app-1", partyId: null, updatedAt: revisitToday }],
      payments: [{ applicationId: "app-1", status: "failed", updatedAt: revisitToday }],
      paymentSucceeded: [],
    });
    expect(at).toBeNull();
  });
});

describe("paidApplicationIdsInRange", () => {
  it("does not move a paid application into today because of a revisit event", () => {
    expect(
      paidApplicationIdsInRange({
        range: todayRange,
        applications: [{ id: "app-1", partyId: null, paymentStatus: "paid", updatedAt: revisitToday }],
        payments: [{ applicationId: "app-1", status: "paid", updatedAt: paidOn27Nov }],
        paymentSucceeded: [
          { applicationId: "app-1", occurredAt: paidOn27Nov },
          { applicationId: "app-1", occurredAt: revisitToday },
        ],
      }),
    ).toEqual([]);
  });

  it("does not count an unpaid application with a failed payment row", () => {
    expect(
      paidApplicationIdsInRange({
        range: todayRange,
        applications: [{ id: "app-1", partyId: null, paymentStatus: "unpaid", updatedAt: revisitToday }],
        payments: [{ applicationId: "app-1", status: "failed", updatedAt: revisitToday }],
        paymentSucceeded: [],
      }),
    ).toEqual([]);
  });

  it("counts one application when the first payment_succeeded is in range twice", () => {
    expect(
      paidApplicationIdsInRange({
        range: todayRange,
        applications: [{ id: "app-1", partyId: null, paymentStatus: "unpaid" }],
        payments: [],
        paymentSucceeded: [
          { applicationId: "app-1", occurredAt: new Date("2026-11-30T01:00:00.000Z") },
          { applicationId: "app-1", occurredAt: new Date("2026-11-30T02:00:00.000Z") },
        ],
      }),
    ).toEqual(["app-1"]);
  });
});

describe("paidRevenueMinorInRange", () => {
  it("sums paid payment rows and ignores a failed payment", () => {
    expect(
      paidRevenueMinorInRange(
        [
          {
            applicationId: "app-1",
            status: "paid",
            updatedAt: paidOn27Nov,
            currency: "USD",
            amountMinor: BigInt(10900),
          },
          {
            applicationId: "app-2",
            status: "failed",
            updatedAt: revisitToday,
            currency: "USD",
            amountMinor: BigInt(10900),
          },
        ],
        {
          from: new Date("2026-11-01T00:00:00.000Z"),
          to: new Date("2026-12-01T00:00:00.000Z"),
        },
      ),
    ).toEqual([{ currency: "USD", amountMinor: BigInt(10900) }]);
  });
});

describe("abandonedPaymentStatusSqlValue", () => {
  it("treats checkout_created as abandoned and paid as not abandoned", () => {
    expect(abandonedPaymentStatusSqlValue("unpaid")).toBe(true);
    expect(abandonedPaymentStatusSqlValue("checkout_created")).toBe(true);
    expect(abandonedPaymentStatusSqlValue("failed")).toBe(true);
    expect(abandonedPaymentStatusSqlValue("paid")).toBe(false);
  });
});
