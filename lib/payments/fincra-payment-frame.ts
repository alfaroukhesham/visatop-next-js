/**
 * Fincra Checkout 2.2.0 accepts `containerId`, but `__createModal` only uses that
 * element when it is at least 485×500. Otherwise it appends `.fc--dist--modal`
 * to `document.body`. The modal class is `position:fixed` covering the viewport,
 * and a container mount replaces the element's innerHTML. That cannot keep the
 * form between the site header and footer at phone widths, so the panel pins
 * the injected overlay to the mount rect instead.
 */
export const FINCRA_INLINE_SUPPORTS_CONTAINER_MOUNT = false;

export const FINCRA_PAYMENT_HISTORY_KEY = "fincraPayment";

export const FINCRA_OVERLAY_SELECTOR = ".fc--dist--modal";

export type TFincraFrameRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

export type TFincraResumePresentation = "summary" | "hosted";

export const fincraPaymentHistoryState = (): { fincraPayment: true } => ({
  fincraPayment: true,
});

export const isFincraPaymentHistoryState = (state: unknown): boolean => {
  if (!state || typeof state !== "object") return false;
  return (state as { fincraPayment?: unknown }).fincraPayment === true;
};

/** A restored inline checkout stays on the summary. Hosted in-app sessions still redirect. */
export const presentFincraResume = (kind: string): TFincraResumePresentation =>
  kind === "fincra_redirect" ? "hosted" : "summary";

/**
 * Clip the Fincra overlay to the mount, never under the sticky header or over
 * the footer. `getBoundingClientRect` is in visual-viewport coordinates and
 * `position:fixed` is in layout-viewport coordinates, so the offset is added.
 */
export const containFincraFrame = (input: {
  mountTop: number;
  mountLeft: number;
  mountWidth: number;
  mountBottom: number;
  headerBottom: number;
  footerTop: number | null;
  viewportHeight: number;
  viewportOffsetTop?: number;
  viewportOffsetLeft?: number;
}): TFincraFrameRect => {
  const offsetTop = input.viewportOffsetTop ?? 0;
  const offsetLeft = input.viewportOffsetLeft ?? 0;
  const top = Math.max(input.mountTop, input.headerBottom, 0);
  const bottomLimit = Math.min(input.viewportHeight, input.footerTop ?? input.viewportHeight, input.mountBottom);
  const height = Math.max(0, bottomLimit - top);
  return {
    top: top + offsetTop,
    left: input.mountLeft + offsetLeft,
    width: Math.max(0, input.mountWidth),
    height,
  };
};

const iframeMatchesPanel = (frame: HTMLElement, height: string): boolean =>
  frame.style.width === "100%" && frame.style.height === height && frame.style.maxHeight === height;

export const pinFincraOverlayToRect = (modal: HTMLElement, rect: TFincraFrameRect): void => {
  const top = `${rect.top}px`;
  const left = `${rect.left}px`;
  const width = `${rect.width}px`;
  const height = `${rect.height}px`;
  const frame = modal.querySelector("iframe");
  const modalMatches =
    modal.hasAttribute("data-fincra-pinned") &&
    modal.style.top === top &&
    modal.style.left === left &&
    modal.style.width === width &&
    modal.style.height === height;
  const frameMatches = !(frame instanceof HTMLElement) || iframeMatchesPanel(frame, height);
  if (modalMatches && frameMatches) return;
  if (!modalMatches) {
    if (!modal.hasAttribute("data-fincra-pin-style")) {
      modal.setAttribute("data-fincra-pin-style", modal.getAttribute("style") ?? "");
    }
    modal.style.position = "fixed";
    modal.style.top = top;
    modal.style.left = left;
    modal.style.width = width;
    modal.style.height = height;
    modal.style.right = "auto";
    modal.style.bottom = "auto";
    modal.style.margin = "0";
    modal.style.zIndex = "35";
    modal.style.maxWidth = width;
    modal.style.maxHeight = height;
    modal.setAttribute("data-fincra-pinned", "");
  }
  if (frame instanceof HTMLElement && !iframeMatchesPanel(frame, height)) {
    frame.style.width = "100%";
    frame.style.height = height;
    frame.style.maxHeight = height;
  }
};

/** Drop the injected overlay. An element we mounted into keeps its own id and previous style. */
export const clearFincraPaymentFrame = (root: ParentNode): void => {
  root.querySelectorAll(FINCRA_OVERLAY_SELECTOR).forEach((node) => {
    if (!(node instanceof HTMLElement)) return;
    if (node.id) {
      node.classList.remove("fc--dist--modal");
      node.removeAttribute("data-fincra-pinned");
      const previous = node.getAttribute("data-fincra-pin-style");
      if (previous !== null) {
        if (previous) node.setAttribute("style", previous);
        else node.removeAttribute("style");
        node.removeAttribute("data-fincra-pin-style");
      }
      return;
    }
    node.remove();
  });
};
