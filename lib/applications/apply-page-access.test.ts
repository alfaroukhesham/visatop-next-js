import { describe, expect, it } from "vitest";
import { classifyApplyPageAccess, isResumeSessionMismatch } from "./resume-session-mismatch";

describe("classifyApplyPageAccess", () => {
  it("recovers a real application opened without its session and 404s unknown ids", () => {
    expect(classifyApplyPageAccess({ granted: true, guestDraftExists: false })).toBe("granted");
    expect(
      classifyApplyPageAccess({
        granted: false,
        guestDraftExists: true,
        resumeCookiePresent: false,
      }),
    ).toBe("recover");
    expect(
      classifyApplyPageAccess({
        granted: false,
        guestDraftExists: true,
        resumeCookiePresent: true,
      }),
    ).toBe("stale_resume");
    expect(
      classifyApplyPageAccess({
        granted: false,
        guestDraftExists: false,
        accountApplicationExists: true,
        hasSession: false,
      }),
    ).toBe("sign_in");
    expect(
      classifyApplyPageAccess({
        granted: false,
        guestDraftExists: false,
        accountApplicationExists: true,
        hasSession: true,
      }),
    ).toBe("recover");
    expect(classifyApplyPageAccess({ granted: false, guestDraftExists: false })).toBe("not_found");
  });

  it("detects the resume mismatch error code", () => {
    expect(isResumeSessionMismatch({ details: { code: "RESUME_SESSION_MISMATCH" } })).toBe(true);
    expect(isResumeSessionMismatch({ code: "NOT_FOUND" })).toBe(false);
  });
});
