import { APPLY_FUNNEL_EVENTS } from "@/lib/analytics/apply-funnel";

export const uniquePaidApplicationCount = (
  events: Array<{ eventName: string; applicationId: string | null }>,
): number => {
  const ids = new Set<string>();
  for (const event of events) {
    if (event.eventName !== APPLY_FUNNEL_EVENTS.paymentSucceeded) continue;
    if (!event.applicationId) continue;
    ids.add(event.applicationId);
  }
  return ids.size;
};

export type TPaidVolumeApplication = {
  id: string;
  partyId: string | null;
  paymentStatus: string;
};

/** Paid travellers attributed to checkout payment rows (works for history with no funnel events). */
export const paidApplicationIdsForCheckoutPayments = (
  applications: TPaidVolumeApplication[],
  paidPayments: Array<{ applicationId: string }>,
): string[] => {
  const partyById = new Map(applications.map((app) => [app.id, app.partyId]));
  const paidDirectIds = new Set<string>();
  const paidPartyIds = new Set<string>();
  for (const paymentRow of paidPayments) {
    paidDirectIds.add(paymentRow.applicationId);
    const partyId = partyById.get(paymentRow.applicationId);
    if (partyId) paidPartyIds.add(partyId);
  }
  return applications
    .filter((app) => app.paymentStatus === "paid")
    .filter(
      (app) => paidDirectIds.has(app.id) || (app.partyId !== null && paidPartyIds.has(app.partyId)),
    )
    .map((app) => app.id);
};

/** Paid KPI: application is paid, or payment_succeeded fired, without double-counting. */
export const paidKpiApplicationIds = (input: {
  checkoutPaidIds: string[];
  paymentSucceededApplicationIds: Array<string | null>;
}): string[] => {
  const ids = new Set(input.checkoutPaidIds);
  for (const id of input.paymentSucceededApplicationIds) {
    if (id) ids.add(id);
  }
  return [...ids];
};

/** Abandoned drafts: created in range and not paid (includes checkout_created). */
export const abandonedPaymentStatusSqlValue = (paymentStatus: string): boolean =>
  paymentStatus !== "paid";

export type TAnalyticsInstantRange = {
  from: Date;
  to: Date;
};

export type TLastPaidApplication = {
  id: string;
  partyId: string | null;
  /** Ignored. A later edit must not move "last paid". */
  updatedAt?: Date;
};

export type TLastPaidPayment = {
  applicationId: string;
  status: string;
  updatedAt: Date;
};

export type TLastPaidFunnelEvent = {
  applicationId: string | null;
  occurredAt: Date;
};

const inInstantRange = (at: Date, range: TAnalyticsInstantRange): boolean =>
  at.getTime() >= range.from.getTime() && at.getTime() < range.to.getTime();

const earliestByApplication = (events: TLastPaidFunnelEvent[]): Map<string, Date> => {
  const first = new Map<string, Date>();
  for (const event of events) {
    if (!event.applicationId) continue;
    const prev = first.get(event.applicationId);
    if (!prev || event.occurredAt.getTime() < prev.getTime()) {
      first.set(event.applicationId, event.occurredAt);
    }
  }
  return first;
};

const coveredByPaidPayment = (
  applicationId: string,
  applications: TLastPaidApplication[],
  payments: TLastPaidPayment[],
): boolean => {
  const app = applications.find((row) => row.id === applicationId);
  return payments.some((payment) => {
    if (payment.status !== "paid") return false;
    if (payment.applicationId === applicationId) return true;
    if (!app?.partyId) return false;
    const payer = applications.find((row) => row.id === payment.applicationId);
    return Boolean(payer?.partyId && payer.partyId === app.partyId);
  });
};

/**
 * Latest real paid-payment time. payment_succeeded is only a fallback for an
 * application with no paid payment row, and only its earliest event counts.
 * application.updatedAt is not an input to the result.
 */
export const lastPaidAt = (input: {
  applications: TLastPaidApplication[];
  payments: TLastPaidPayment[];
  paymentSucceeded: TLastPaidFunnelEvent[];
}): Date | null => {
  const times = input.payments
    .filter((payment) => payment.status === "paid")
    .map((payment) => payment.updatedAt.getTime());
  for (const [applicationId, occurredAt] of earliestByApplication(input.paymentSucceeded)) {
    if (coveredByPaidPayment(applicationId, input.applications, input.payments)) continue;
    times.push(occurredAt.getTime());
  }
  if (times.length === 0) return null;
  return new Date(Math.max(...times));
};

/** Distinct applications paid in range. Failed payments and later duplicate events do not count. */
export const paidApplicationIdsInRange = (input: {
  range: TAnalyticsInstantRange;
  applications: Array<TLastPaidApplication & { paymentStatus: string }>;
  payments: TLastPaidPayment[];
  paymentSucceeded: TLastPaidFunnelEvent[];
}): string[] => {
  const ids = new Set<string>();
  for (const payment of input.payments) {
    if (payment.status !== "paid") continue;
    if (!inInstantRange(payment.updatedAt, input.range)) continue;
    const payer = input.applications.find((row) => row.id === payment.applicationId);
    for (const app of input.applications) {
      if (app.paymentStatus !== "paid") continue;
      const sameParty = Boolean(app.partyId && payer?.partyId && app.partyId === payer.partyId);
      if (app.id === payment.applicationId || sameParty) ids.add(app.id);
    }
  }
  for (const [applicationId, occurredAt] of earliestByApplication(input.paymentSucceeded)) {
    if (!inInstantRange(occurredAt, input.range)) continue;
    if (coveredByPaidPayment(applicationId, input.applications, input.payments)) continue;
    ids.add(applicationId);
  }
  return [...ids];
};

/** Revenue is the sum of paid payment rows in range, never funnel events. */
export const paidRevenueMinorInRange = (
  payments: Array<TLastPaidPayment & { currency: string; amountMinor: bigint }>,
  range: TAnalyticsInstantRange,
): Array<{ currency: string; amountMinor: bigint }> => {
  const totals = new Map<string, bigint>();
  for (const payment of payments) {
    if (payment.status !== "paid") continue;
    if (!inInstantRange(payment.updatedAt, range)) continue;
    totals.set(payment.currency, (totals.get(payment.currency) ?? BigInt(0)) + payment.amountMinor);
  }
  return [...totals.entries()].map(([currency, amountMinor]) => ({ currency, amountMinor }));
};
