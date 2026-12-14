/** Stop the spinner if the inline widget never becomes usable. */
export const FINCRA_INLINE_WATCHDOG_MS = 12_000;

export const FINCRA_INLINE_WATCHDOG_POLL_MS = 250;

const PAINTED_IFRAME_MIN_HEIGHT = 48;

let configuredLimitMs = FINCRA_INLINE_WATCHDOG_MS;

export const fincraInlineWatchdogLimitMs = (): number => configuredLimitMs;

export const setFincraInlineWatchdogLimitMsForTests = (ms: number): void => {
  configuredLimitMs = ms;
};

export const resetFincraInlineWatchdogLimitForTests = (): void => {
  configuredLimitMs = FINCRA_INLINE_WATCHDOG_MS;
};

export type TFincraInlineWatchdogDecision = "wait" | "ready" | "timeout";

/**
 * `ready` once a Fincra iframe has painted. `timeout` once the limit passes
 * with no paint. A painted iframe stays ready so a customer filling the form
 * is not interrupted.
 */
export const decideFincraInlineWatchdog = (params: {
  elapsedMs: number;
  painted: boolean;
  limitMs?: number;
}): TFincraInlineWatchdogDecision => {
  if (params.painted) return "ready";
  const limit = params.limitMs ?? fincraInlineWatchdogLimitMs();
  if (params.elapsedMs >= limit) return "timeout";
  return "wait";
};

type TFrameProbe = {
  getAttribute: (qualifiedName: string) => string | null;
  getBoundingClientRect: () => { height: number };
};

export type TFincraFrameRoot = {
  querySelectorAll: (selectors: string) => ArrayLike<TFrameProbe>;
};

const FINCRA_IFRAME_SELECTOR = ".fc--dist--modal iframe, .fc--modal-content iframe";

/** True when the widget inserted a visible checkout.fincra.com iframe. */
export const isFincraInlineFramePainted = (root: TFincraFrameRoot): boolean => {
  const frames = root.querySelectorAll(FINCRA_IFRAME_SELECTOR);
  for (let index = 0; index < frames.length; index += 1) {
    const frame = frames[index];
    if (!frame) continue;
    const src = frame.getAttribute("src") ?? "";
    if (!src || src === "about:blank") continue;
    if (!/checkout\.fincra\.com/i.test(src)) continue;
    if (frame.getBoundingClientRect().height >= PAINTED_IFRAME_MIN_HEIGHT) return true;
  }
  return false;
};
