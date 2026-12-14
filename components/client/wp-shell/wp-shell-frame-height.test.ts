import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  WP_SHELL_LANG_OVERLAY_MIN_WIDTH_PX,
  resolveWpShellFrameHeight,
} from "./wp-shell-frame-height";
import { LANG_TRIGGER_TO_FOCUS_SOURCE } from "./wp-shell-lang-focus";

const langTriggerToFocus = new Function(
  `${LANG_TRIGGER_TO_FOCUS_SOURCE}; return langTriggerToFocus;`,
)() as (
  active: { closest?: (selector: string) => unknown } | null,
  desktop: boolean,
) => { focus?: () => void } | null;

const SLOT_PX = 130;

describe("langTriggerToFocus", () => {
  const trigger = { closest: () => switcher, focus: () => undefined };
  const switcher = {
    querySelector: (selector: string) => (selector === ".lang-switcher-trigger" ? trigger : null),
  };
  const option = { closest: (selector: string) => (selector.includes("lang-switcher") ? switcher : null) };

  it("returns the trigger when Escape closes the menu from an option on a wide viewport", () => {
    expect(langTriggerToFocus(option, true)).toBe(trigger);
  });

  it("leaves focus on the trigger, and does not move focus at 991px and below or from outside the switcher", () => {
    expect(langTriggerToFocus(trigger, true)).toBeNull();
    expect(langTriggerToFocus(option, false)).toBeNull();
    expect(langTriggerToFocus({ closest: () => null }, true)).toBeNull();
    expect(langTriggerToFocus(null, true)).toBeNull();
    const frame = readFileSync(path.join(__dirname, "wp-shell-frame.tsx"), "utf8");
    expect(frame).toContain("if (desktopLangOverlay()) closeLangMenuRestoreFocus()");
    expect(frame).toContain('document.addEventListener("focusout"');
    expect(frame).toContain("closeLangMenuAndNotify();");
  });
});

describe("resolveWpShellFrameHeight", () => {
  it("grows the header iframe to the reported height while the language menu is open at 992px and wider", () => {
    expect(WP_SHELL_LANG_OVERLAY_MIN_WIDTH_PX).toBe(992);
    expect(
      resolveWpShellFrameHeight({
        kind: "header",
        reportedHeight: 410,
        menuOpen: false,
        langMenuOpen: true,
        viewportHeight: 800,
        viewportWidth: 1280,
        slotHeightPx: SLOT_PX,
      }),
    ).toBe(410);
    expect(
      resolveWpShellFrameHeight({
        kind: "header",
        reportedHeight: 286.2,
        menuOpen: false,
        langMenuOpen: true,
        viewportHeight: 900,
        viewportWidth: 992,
        slotHeightPx: SLOT_PX,
      }),
    ).toBe(287);
  });

  it("keeps the 130px slot at 991px and below, and when the language menu is closed", () => {
    expect(
      resolveWpShellFrameHeight({
        kind: "header",
        reportedHeight: 410,
        menuOpen: false,
        langMenuOpen: true,
        viewportHeight: 700,
        viewportWidth: 991,
        slotHeightPx: SLOT_PX,
      }),
    ).toBe(SLOT_PX);
    expect(
      resolveWpShellFrameHeight({
        kind: "header",
        reportedHeight: 410,
        menuOpen: false,
        langMenuOpen: true,
        viewportHeight: 700,
        viewportWidth: 320,
        slotHeightPx: SLOT_PX,
      }),
    ).toBe(SLOT_PX);
    expect(
      resolveWpShellFrameHeight({
        kind: "header",
        reportedHeight: 410,
        menuOpen: false,
        langMenuOpen: false,
        viewportHeight: 800,
        viewportWidth: 1280,
        slotHeightPx: SLOT_PX,
      }),
    ).toBe(SLOT_PX);
  });

  it("still fills the viewport when the burger menu is open", () => {
    expect(
      resolveWpShellFrameHeight({
        kind: "header",
        reportedHeight: 410,
        menuOpen: true,
        langMenuOpen: true,
        viewportHeight: 640,
        viewportWidth: 320,
        slotHeightPx: SLOT_PX,
      }),
    ).toBe(640);
    expect(
      resolveWpShellFrameHeight({
        kind: "header",
        reportedHeight: 410,
        menuOpen: true,
        langMenuOpen: false,
        viewportHeight: 800,
        viewportWidth: 1280,
        slotHeightPx: SLOT_PX,
      }),
    ).toBe(800);
  });

  it("leaves footer height on the reported value", () => {
    expect(
      resolveWpShellFrameHeight({
        kind: "footer",
        reportedHeight: 220,
        menuOpen: false,
        langMenuOpen: true,
        viewportHeight: 800,
        viewportWidth: 1280,
        slotHeightPx: SLOT_PX,
      }),
    ).toBe(220);
    expect(
      resolveWpShellFrameHeight({
        kind: "footer",
        reportedHeight: 0,
        menuOpen: false,
        langMenuOpen: false,
        viewportHeight: 800,
        viewportWidth: 1280,
        slotHeightPx: SLOT_PX,
      }),
    ).toBeNull();
  });

  it("keeps a closed burger from collapsing the desktop language overlay", () => {
    const frame = readFileSync(path.join(__dirname, "wp-shell-frame.tsx"), "utf8");
    expect(frame).toContain("if (!langMenuOpenRef.current) setHeightPx(HEADER_SLOT_HEIGHT_PX)");
    expect(frame).toContain("langMenuOpen: langMenuOpen");
    expect(frame).toContain("resolveWpShellFrameHeight");
  });

  it("stays on the slot when the language menu is open but the reported height is unusable", () => {
    expect(
      resolveWpShellFrameHeight({
        kind: "header",
        reportedHeight: Number.NaN,
        menuOpen: false,
        langMenuOpen: true,
        viewportHeight: 800,
        viewportWidth: 1280,
        slotHeightPx: SLOT_PX,
      }),
    ).toBe(SLOT_PX);
  });
});
