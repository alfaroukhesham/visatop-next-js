/** @vitest-environment jsdom */

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AdminApplicationTimeline } from "./admin-application-timeline";
import type { TApplicationTimelineItem } from "@/lib/admin/assemble-application-timeline";

const item = (
  partial: Partial<TApplicationTimelineItem> & Pick<TApplicationTimelineItem, "id" | "title">,
): TApplicationTimelineItem => ({
  at: new Date("2026-11-05T10:00:00.000Z"),
  detail: null,
  travellerLabel: null,
  tone: "default",
  ...partial,
});

describe("AdminApplicationTimeline", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows the event count and bounds the list height", () => {
    render(
      <AdminApplicationTimeline
        items={[
          item({ id: "1", title: "Application created" }),
          item({ id: "2", title: "Passport copy uploaded" }),
        ]}
      />,
    );
    expect(screen.getByText("Timeline")).toBeInTheDocument();
    expect(screen.getByText("2 events")).toBeInTheDocument();
    const list = screen.getByRole("list");
    expect(list.className).toMatch(/max-h-\[28rem\]/);
    expect(list.className).toMatch(/overflow-y-auto/);
  });

  it("highlights alert rows with destructive text and a status dot", () => {
    render(
      <AdminApplicationTimeline
        items={[
          item({ id: "ok", title: "Application created" }),
          item({
            id: "fail",
            title: "Passport upload failed",
            detail: "File too large",
            tone: "alert",
          }),
        ]}
      />,
    );
    const failed = screen.getByText("Passport upload failed");
    expect(failed.className).toMatch(/text-destructive/);
    expect(failed.className).toMatch(/font-medium/);
    expect(failed.querySelector(".bg-destructive")).not.toBeNull();
    expect(screen.getByText("File too large").className).toMatch(/text-destructive/);
    expect(screen.getByText("Application created").className).not.toMatch(/text-destructive/);
  });

  it("keeps long titles wrapping and uses tighter mobile grouping", () => {
    render(
      <AdminApplicationTimeline
        items={[
          item({
            id: "webhook",
            title: "Payment webhook received",
            detail: "Checkout session completed · Paid",
          }),
        ]}
      />,
    );
    expect(screen.getByText("Payment webhook received").className).toMatch(/break-words/);
    expect(screen.getByText("Checkout session completed · Paid").className).toMatch(/break-words/);
    expect(screen.getByText("Checkout session completed · Paid").className).toMatch(/text-xs/);
    const row = screen.getByRole("listitem");
    expect(row.className).toMatch(/gap-0\.5/);
    expect(screen.getByRole("list").className).toMatch(/space-y-4/);
  });
});
