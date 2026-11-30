import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildClarityRecordingsUrl,
  tagClarityApplication,
  type TClarityApplicationContext,
} from "@/lib/analytics/clarity";
import { getExplicitClarityProjectId } from "@/lib/analytics/clarity-project-id";

const originalProjectId = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;

const APPLICATION_ID = "11111111-1111-4111-8111-111111111111";

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalProjectId === undefined) {
    delete process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;
  } else {
    process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID = originalProjectId;
  }
});

const installClarity = (): unknown[][] => {
  const calls: unknown[][] = [];
  vi.stubGlobal("window", {
    clarity: (...args: unknown[]) => {
      calls.push(args);
    },
  });
  return calls;
};

describe("tagClarityApplication", () => {
  it("is a no-op when window.clarity is missing", () => {
    vi.stubGlobal("window", {});
    expect(() =>
      tagClarityApplication({
        applicationId: APPLICATION_ID,
        paymentStatus: "paid",
        nationalityCode: "IN",
        currency: "AED",
      }),
    ).not.toThrow();
  });

  it("is a no-op without a window", () => {
    vi.stubGlobal("window", undefined);
    expect(() => tagClarityApplication({ applicationId: APPLICATION_ID })).not.toThrow();
  });

  it("identifies the application and sets paid tags without a friendly name", () => {
    const calls = installClarity();
    tagClarityApplication({
      applicationId: APPLICATION_ID,
      paymentStatus: "paid",
      nationalityCode: "in",
      currency: "aed",
    });

    expect(calls).toEqual([
      ["identify", APPLICATION_ID],
      ["set", "application_id", APPLICATION_ID],
      ["set", "payment_status", "paid"],
      ["set", "nationality", "IN"],
      ["set", "currency", "AED"],
    ]);
  });

  it("maps any non-paid status to unpaid and skips unknown status", () => {
    const calls = installClarity();
    tagClarityApplication({
      applicationId: APPLICATION_ID,
      paymentStatus: "checkout_created",
    });
    tagClarityApplication({ applicationId: APPLICATION_ID });

    expect(calls).toEqual([
      ["identify", APPLICATION_ID],
      ["set", "application_id", APPLICATION_ID],
      ["set", "payment_status", "unpaid"],
      ["identify", APPLICATION_ID],
      ["set", "application_id", APPLICATION_ID],
    ]);
  });

  it("does not forward email, name, phone, or passport", () => {
    const calls = installClarity();
    const context = {
      applicationId: APPLICATION_ID,
      paymentStatus: "unpaid",
      nationalityCode: "AE",
      currency: "USD",
      email: "guest@example.com",
      fullName: "Ada Lovelace",
      phone: "+971500000000",
      passportNumber: "A1234567",
    } as TClarityApplicationContext;

    tagClarityApplication(context);

    const flat = calls.flat().map((value) => String(value));
    expect(flat.some((value) => value.includes("@"))).toBe(false);
    expect(flat.some((value) => /ada|lovelace|passport|\+971|A1234567/i.test(value))).toBe(false);
    expect(calls[0]).toEqual(["identify", APPLICATION_ID]);
    expect(calls.some((call) => call[0] === "consent")).toBe(false);
  });

  it("drops ids and codes that are not safe tags", () => {
    const calls = installClarity();
    tagClarityApplication({ applicationId: "guest@example.com", paymentStatus: "paid" });
    tagClarityApplication({
      applicationId: APPLICATION_ID,
      nationalityCode: "United Arab Emirates",
      currency: "dirham",
    });

    expect(calls).toEqual([
      ["identify", APPLICATION_ID],
      ["set", "application_id", APPLICATION_ID],
    ]);
  });
});

describe("buildClarityRecordingsUrl", () => {
  it("links to the recordings page without a filter query", () => {
    expect(buildClarityRecordingsUrl("waxpllatey")).toBe(
      "https://clarity.microsoft.com/projects/view/waxpllatey/impressions",
    );
    expect(buildClarityRecordingsUrl(" waxpllatey ")).not.toContain("?");
    expect(buildClarityRecordingsUrl("")).toBeNull();
    expect(buildClarityRecordingsUrl("bad id")).toBeNull();
  });
});

describe("getExplicitClarityProjectId", () => {
  it("is null unless the env var is a non-empty project id", () => {
    delete process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;
    expect(getExplicitClarityProjectId()).toBeNull();

    process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID = "   ";
    expect(getExplicitClarityProjectId()).toBeNull();

    process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID = "waxpllatey";
    expect(getExplicitClarityProjectId()).toBe("waxpllatey");
  });
});
