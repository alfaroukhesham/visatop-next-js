export type TInAppBrowser = "facebook" | "instagram" | "messenger" | "tiktok";

/**
 * Facebook, Instagram, Messenger, and TikTok webviews. Their user agents are
 * stable; the inline Fincra iframe is not. Match the in-app token, not the
 * word "Facebook" on a normal mobile browser.
 */
export const detectInAppBrowser = (userAgent: string | null | undefined): TInAppBrowser | null => {
  const ua = userAgent ?? "";
  if (!ua.trim()) return null;
  if (/BytedanceWebview|musical_ly|\bTikTok\b/i.test(ua)) return "tiktok";
  if (/\bInstagram\b/i.test(ua)) return "instagram";
  if (/MessengerForiOS|MessengerLite|FBAN\/Messenger|FB_IAB\/MESSENGER|\bMessenger\b/i.test(ua)) {
    return "messenger";
  }
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) return "facebook";
  return null;
};

/** Hosted checkout when the client asked for it, or the browser is an in-app webview. */
export const resolveFincraCheckoutMode = (params: {
  requestedMode: unknown;
  userAgent: string | null | undefined;
}): "inline" | "hosted" => {
  if (params.requestedMode === "hosted") return "hosted";
  if (detectInAppBrowser(params.userAgent)) return "hosted";
  return "inline";
};
