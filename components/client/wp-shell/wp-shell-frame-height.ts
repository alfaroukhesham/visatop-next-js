/** Desktop language submenu grows the header iframe above this width. Burger behavior stays at and below 991px. */
export const WP_SHELL_LANG_OVERLAY_MIN_WIDTH_PX = 992;

interface IResolveWpShellFrameHeightInput {
  kind: "header" | "footer";
  reportedHeight: number;
  menuOpen: boolean;
  langMenuOpen: boolean;
  viewportHeight: number;
  viewportWidth: number;
  slotHeightPx: number;
}

/**
 * Height to apply from a `wp-shell:height` message.
 * The burger drawer still fills the viewport. On wide screens an open language
 * submenu uses the iframe's reported height as an overlay; every other header
 * message stays on the layout slot so the page does not shift.
 */
export const resolveWpShellFrameHeight = (
  input: IResolveWpShellFrameHeightInput,
): number | null => {
  if (input.kind === "footer") {
    return Number.isFinite(input.reportedHeight) && input.reportedHeight > 0
      ? input.reportedHeight
      : null;
  }

  if (input.menuOpen && input.viewportHeight > 0) {
    return input.viewportHeight;
  }

  const langOverlay =
    input.langMenuOpen &&
    !input.menuOpen &&
    input.viewportWidth >= WP_SHELL_LANG_OVERLAY_MIN_WIDTH_PX &&
    Number.isFinite(input.reportedHeight) &&
    input.reportedHeight > 0;

  if (langOverlay) {
    return Math.max(input.slotHeightPx, Math.ceil(input.reportedHeight));
  }

  return input.slotHeightPx;
};
