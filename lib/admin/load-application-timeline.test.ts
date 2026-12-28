import { describe, expect, it } from "vitest";
import {
  TIMELINE_FUNNEL_EVENT_LIMIT,
  timelineApplicationIds,
} from "@/lib/admin/load-application-timeline";

describe("timelineApplicationIds", () => {
  it("uses party member ids when the application belongs to a party", () => {
    expect(timelineApplicationIds("app-1", ["app-1", "app-2"])).toEqual(["app-1", "app-2"]);
  });

  it("falls back to the viewed application when there is no party", () => {
    expect(timelineApplicationIds("app-1", [])).toEqual(["app-1"]);
  });

  it("caps the admin timeline funnel query at the newest 200 rows", () => {
    expect(TIMELINE_FUNNEL_EVENT_LIMIT).toBe(200);
  });
});
