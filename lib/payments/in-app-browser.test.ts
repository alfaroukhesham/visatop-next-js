import { describe, expect, it } from "vitest";
import { detectInAppBrowser, resolveFincraCheckoutMode } from "./in-app-browser";

const safariIphone =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

const facebookIos =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F79 [FBAN/FBIOS;FBAV/450.0.0.32.109;FBDV/iPhone15,2;]";

describe("detectInAppBrowser", () => {
  it("recognises Facebook, Instagram, Messenger, and TikTok webviews", () => {
    expect(detectInAppBrowser(facebookIos)).toBe("facebook");
    expect(detectInAppBrowser("Mozilla/5.0 [FB_IAB/FB4A;FBAV/450.0.0.0.0;]")).toBe("facebook");
    expect(detectInAppBrowser("Mozilla/5.0 Instagram 312.0.0.0.75 (iPhone; iOS 17_5)")).toBe("instagram");
    expect(detectInAppBrowser("Mozilla/5.0 [FBAN/MessengerForiOS;FBAV/440.0;]")).toBe("messenger");
    expect(detectInAppBrowser("Mozilla/5.0 musical_ly_123 (Linux; Android 14; wv) BytedanceWebview")).toBe(
      "tiktok",
    );
  });

  it("leaves normal mobile browsers on the inline path", () => {
    expect(detectInAppBrowser(safariIphone)).toBeNull();
    expect(detectInAppBrowser("Mozilla/5.0 (Linux; Android 14) Chrome/120.0.0.0 Mobile")).toBeNull();
    expect(detectInAppBrowser("")).toBeNull();
    expect(detectInAppBrowser(null)).toBeNull();
  });
});

describe("resolveFincraCheckoutMode", () => {
  it("uses hosted checkout for an explicit request or an in-app browser", () => {
    expect(resolveFincraCheckoutMode({ requestedMode: "hosted", userAgent: safariIphone })).toBe("hosted");
    expect(resolveFincraCheckoutMode({ requestedMode: "inline", userAgent: facebookIos })).toBe("hosted");
    expect(resolveFincraCheckoutMode({ requestedMode: undefined, userAgent: facebookIos })).toBe("hosted");
    expect(resolveFincraCheckoutMode({ requestedMode: undefined, userAgent: safariIphone })).toBe("inline");
  });
});
