import { describe, expect, it } from "vitest";
import { classifyApplyPageAccess, isResumeSessionMismatch } from "./resume-session-mismatch";

describe("classifyApplyPageAccess", () => {
  it("returns one recovery result for every caller who is not granted the row", () => {
    expect(classifyApplyPageAccess({ granted: true })).toBe("granted");
    expect(classifyApplyPageAccess({ granted: false })).toBe("recover");
  });

  it("detects the resume mismatch error code", () => {
    expect(isResumeSessionMismatch({ details: { code: "RESUME_SESSION_MISMATCH" } })).toBe(true);
    expect(isResumeSessionMismatch({ code: "NOT_FOUND" })).toBe(false);
  });
});
