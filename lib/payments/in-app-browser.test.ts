import { describe, expect, it } from "vitest";
import { detectInAppBrowser, resolveFincraCheckoutMode } from "./in-app-browser";

const safariIphone =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

const facebookIos =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F79 [FBAN/FBIOS;FBAV/450.0.0.32.109;FBDV/iPhone15,2;]";

const androidChrome = "Mozilla/5.0 (Linux; Android 14) Chrome/120.0.0.0 Mobile";

const iosGoogleApp =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/351.0.123456789 Mobile/15E148 Safari/604.1";

const androidGoogleApp =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 GSA/15.49.32.28.arm64";

const androidWebView =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240805.005; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36";

describe("detectInAppBrowser", () => {
  it("recognises Facebook, Instagram, Messenger, and TikTok webviews", () => {
    expect(detectInAppBrowser(facebookIos)).toBe("facebook");
    expect(detectInAppBrowser("Mozilla/5.0 [FB_IAB/FB4A;FBAV/450.0.0.0.0;]")).toBe("facebook");
    expect(detectInAppBrowser("Mozilla/5.0 Instagram 312.0.0.0.75 (iPhone; iOS 17_5)")).toBe("instagram");
    expect(detectInAppBrowser("Mozilla/5.0 [FBAN/MessengerForiOS;FBAV/440.0;]")).toBe("messenger");
    expect(detectInAppBrowser("Mozilla/5.0 musical_ly_123 (Linux; Android 14; wv) BytedanceWebview")).toBe(
      "tiktok",
    );
    expect(
      detectInAppBrowser(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 [FB_IAB/FB4A;FBAV/450.0.0.0.0;]",
      ),
    ).toBe("facebook");
    expect(
      detectInAppBrowser(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Instagram 312.0.0.0.75",
      ),
    ).toBe("instagram");
  });

  it("recognises the Google app and other Android WebViews", () => {
    expect(detectInAppBrowser(iosGoogleApp)).toBe("google");
    expect(detectInAppBrowser(androidGoogleApp)).toBe("google");
    expect(detectInAppBrowser(androidWebView)).toBe("android_webview");
  });

  it("leaves normal mobile browsers on the inline path", () => {
    expect(detectInAppBrowser(safariIphone)).toBeNull();
    expect(detectInAppBrowser(androidChrome)).toBeNull();
    expect(detectInAppBrowser("")).toBeNull();
    expect(detectInAppBrowser(null)).toBeNull();
  });
});

describe("resolveFincraCheckoutMode", () => {
  it("uses hosted checkout for an explicit request or an in-app browser", () => {
    expect(resolveFincraCheckoutMode({ requestedMode: "hosted", userAgent: safariIphone })).toBe("hosted");
    expect(resolveFincraCheckoutMode({ requestedMode: "inline", userAgent: facebookIos })).toBe("hosted");
    expect(resolveFincraCheckoutMode({ requestedMode: undefined, userAgent: facebookIos })).toBe("hosted");
    expect(resolveFincraCheckoutMode({ requestedMode: undefined, userAgent: iosGoogleApp })).toBe("hosted");
    expect(resolveFincraCheckoutMode({ requestedMode: undefined, userAgent: androidGoogleApp })).toBe("hosted");
    expect(resolveFincraCheckoutMode({ requestedMode: undefined, userAgent: androidWebView })).toBe("hosted");
    expect(resolveFincraCheckoutMode({ requestedMode: undefined, userAgent: safariIphone })).toBe("inline");
    expect(resolveFincraCheckoutMode({ requestedMode: undefined, userAgent: androidChrome })).toBe("inline");
  });
});
