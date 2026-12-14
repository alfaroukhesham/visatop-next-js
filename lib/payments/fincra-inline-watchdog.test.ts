import { afterEach, describe, expect, it } from "vitest";
import {
  FINCRA_INLINE_WATCHDOG_MS,
  decideFincraInlineWatchdog,
  isFincraInlineFramePainted,
  resetFincraInlineWatchdogLimitForTests,
  type TFincraFrameRoot,
} from "./fincra-inline-watchdog";

afterEach(() => {
  resetFincraInlineWatchdogLimitForTests();
});

const frame = (src: string, height: number) => ({
  getAttribute: (name: string) => (name === "src" ? src : null),
  getBoundingClientRect: () => ({ height }),
});

const rootWith = (frames: ReturnType<typeof frame>[]): TFincraFrameRoot => ({
  querySelectorAll: () => frames,
});

describe("decideFincraInlineWatchdog", () => {
  it("waits until the limit, then times out if the iframe never paints", () => {
    expect(decideFincraInlineWatchdog({ elapsedMs: FINCRA_INLINE_WATCHDOG_MS - 1, painted: false })).toBe(
      "wait",
    );
    expect(decideFincraInlineWatchdog({ elapsedMs: FINCRA_INLINE_WATCHDOG_MS, painted: false })).toBe(
      "timeout",
    );
    expect(decideFincraInlineWatchdog({ elapsedMs: 0, painted: false, limitMs: 0 })).toBe("timeout");
  });

  it("treats a painted iframe as ready even after the limit", () => {
    expect(decideFincraInlineWatchdog({ elapsedMs: 500, painted: true })).toBe("ready");
    expect(
      decideFincraInlineWatchdog({ elapsedMs: FINCRA_INLINE_WATCHDOG_MS + 5_000, painted: true }),
    ).toBe("ready");
  });
});

describe("isFincraInlineFramePainted", () => {
  it("requires a visible checkout.fincra.com iframe", () => {
    expect(
      isFincraInlineFramePainted(
        rootWith([frame("https://checkout.fincra.com/pay/fcr-p-abc", 480)]),
      ),
    ).toBe(true);
    expect(
      isFincraInlineFramePainted(
        rootWith([frame("https://sandbox-checkout.fincra.com/pay/fcr-p-abc", 200)]),
      ),
    ).toBe(true);
    expect(
      isFincraInlineFramePainted(rootWith([frame("https://checkout.fincra.com/pay/fcr-p-abc", 40)])),
    ).toBe(false);
    expect(isFincraInlineFramePainted(rootWith([frame("about:blank", 600)]))).toBe(false);
    expect(isFincraInlineFramePainted(rootWith([frame("https://evil.example/pay", 600)]))).toBe(false);
    expect(isFincraInlineFramePainted(rootWith([]))).toBe(false);
  });
});
