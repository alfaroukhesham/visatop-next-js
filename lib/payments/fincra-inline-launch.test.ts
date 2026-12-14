import { describe, expect, it } from "vitest";
import {
  classifyFincraInlineLaunch,
  decideFincraInlineResume,
  decideProviderCheckoutResume,
} from "./fincra-inline-launch";

describe("classifyFincraInlineLaunch", () => {
  it("treats a resolved widget open as success", () => {
    expect(
      classifyFincraInlineLaunch({ returned: undefined, thrown: null, httpStatus: 200, onFailed: false }),
    ).toEqual({ ok: true });
  });

  it("treats a null return as a leftover modal", () => {
    expect(classifyFincraInlineLaunch({ returned: null, thrown: null })).toEqual({
      ok: false,
      failure: "null_widget",
    });
  });

  it("treats a thrown initialize as a failure", () => {
    expect(
      classifyFincraInlineLaunch({ returned: undefined, thrown: new Error("network down") }),
    ).toEqual({ ok: false, failure: "threw" });
  });

  it("treats HTTP 409 and the duplicate-reference message as a failed launch", () => {
    expect(
      classifyFincraInlineLaunch({ returned: undefined, thrown: null, httpStatus: 409, onFailed: true }),
    ).toEqual({ ok: false, failure: "duplicate_reference" });
    expect(
      classifyFincraInlineLaunch({
        returned: undefined,
        thrown: new Error("Duplicate payment reference"),
      }),
    ).toEqual({ ok: false, failure: "duplicate_reference" });
  });

  it("treats a swallowed widget onFailed as a failure", () => {
    expect(
      classifyFincraInlineLaunch({ returned: undefined, thrown: null, onFailed: true }),
    ).toEqual({ ok: false, failure: "threw" });
  });
});

describe("decideFincraInlineResume", () => {
  it("rotates a restored open session that has not launched this reference yet", () => {
    expect(
      decideFincraInlineResume({ restoredOpenSession: true, referenceAlreadyLaunched: false }),
    ).toBe("rotate");
  });

  it("launches only a fresh reference and rotates one already opened in this view", () => {
    expect(
      decideFincraInlineResume({ restoredOpenSession: false, referenceAlreadyLaunched: false }),
    ).toBe("launch");
    expect(
      decideFincraInlineResume({ restoredOpenSession: true, referenceAlreadyLaunched: true }),
    ).toBe("rotate");
    expect(
      decideFincraInlineResume({ restoredOpenSession: false, referenceAlreadyLaunched: true }),
    ).toBe("rotate");
  });

  it("reuses an open Ziina intent and rotates Fincra", () => {
    expect(decideProviderCheckoutResume("ziina")).toBe("reuse");
    expect(decideProviderCheckoutResume("fincra")).toBe("rotate");
  });
});
