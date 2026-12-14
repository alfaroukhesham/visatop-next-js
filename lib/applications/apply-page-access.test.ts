import { describe, expect, it } from "vitest";
import { classifyApplyPageAccess, isResumeSessionMismatch } from "./resume-session-mismatch";

describe("classifyApplyPageAccess", () => {
  it("shows the latest-link notice when a guest draft exists without a matching session", () => {
    expect(classifyApplyPageAccess({ granted: false, guestDraftExists: true })).toBe("stale_resume");
    expect(classifyApplyPageAccess({ granted: true, guestDraftExists: false })).toBe("granted");
    expect(classifyApplyPageAccess({ granted: false, guestDraftExists: false })).toBe("not_found");
  });

  it("detects the resume mismatch error code", () => {
    expect(isResumeSessionMismatch({ details: { code: "RESUME_SESSION_MISMATCH" } })).toBe(true);
    expect(isResumeSessionMismatch({ code: "NOT_FOUND" })).toBe(false);
  });
});
