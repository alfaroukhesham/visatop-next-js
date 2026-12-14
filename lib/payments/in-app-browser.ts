export type TInAppBrowser =
  | "facebook"
  | "instagram"
  | "messenger"
  | "tiktok"
  | "google"
  | "android_webview";

/**
 * In-app webviews whose inline payment iframe is unreliable.
 * Named apps are matched before the generic Android WebView token so
 * Facebook, Instagram, Messenger, and TikTok keep their own labels.
 * The Google app is `GSA/`. Other Android WebViews are `; wv)`.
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
  if (/\bGSA\//i.test(ua)) return "google";
  if (/;\s*wv\)/.test(ua)) return "android_webview";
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
