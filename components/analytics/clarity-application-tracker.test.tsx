/** @vitest-environment jsdom */

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ClarityApplicationTracker } from "@/components/analytics/clarity-application-tracker";

const APPLICATION_ID = "11111111-1111-4111-8111-111111111111";

type TClarityWindow = Window & { clarity?: (...args: unknown[]) => void };

const identifyCount = (calls: unknown[][]): number =>
  calls.filter((call) => call[0] === "identify").length;

describe("ClarityApplicationTracker", () => {
  const calls: unknown[][] = [];

  afterEach(() => {
    cleanup();
    calls.length = 0;
    delete (window as TClarityWindow).clarity;
  });

  it("identifies once across unchanged checkout_created polls, then once more when paid", () => {
    (window as TClarityWindow).clarity = (...args: unknown[]) => {
      calls.push(args);
    };
    const props = {
      applicationId: APPLICATION_ID,
      paymentStatus: "checkout_created",
      nationalityCode: "IN",
      currency: "AED",
    };
    const view = render(<ClarityApplicationTracker {...props} />);
    for (let poll = 0; poll < 5; poll += 1) {
      view.rerender(<ClarityApplicationTracker {...props} />);
    }

    expect(identifyCount(calls)).toBe(1);
    expect(calls.filter((call) => call[1] === "payment_status").map((call) => call[2])).toEqual([
      "unpaid",
    ]);

    view.rerender(<ClarityApplicationTracker {...props} paymentStatus="paid" />);

    expect(identifyCount(calls)).toBe(2);
    expect(calls.filter((call) => call[1] === "payment_status").map((call) => call[2])).toEqual([
      "unpaid",
      "paid",
    ]);
  });
});
