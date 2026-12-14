import type { FincraFeeBearer } from "@/lib/payments/resolve-payment-provider";
import { fincraMinorToMajorNumber } from "@/lib/payments/fincra-amounts";
import { publicAsset } from "@/lib/app-href";
import {
  classifyFincraInlineLaunch,
  type TFincraInlineLaunchFailure,
} from "@/lib/payments/fincra-inline-launch";

/**
 * Self-hosted Fincra Checkout Standard widget.
 * Version: @fincra-engineering/checkout@2.2.0
 * Source: https://unpkg.com/@fincra-engineering/checkout@2.2.0/dist/inline.min.js
 * sha256: af34945fc7e2a0318a268aca741947d2826fb47e8ec45a40b04f2a8e398a080f
 */
export const FINCRA_INLINE_WIDGET_VERSION = "2.2.0";
export const FINCRA_INLINE_WIDGET_SOURCE_URL =
  "https://unpkg.com/@fincra-engineering/checkout@2.2.0/dist/inline.min.js";
export const FINCRA_INLINE_WIDGET_SHA256 =
  "af34945fc7e2a0318a268aca741947d2826fb47e8ec45a40b04f2a8e398a080f";
export const FINCRA_INLINE_SCRIPT_PATH = "/vendor/fincra-checkout-2.2.0/inline.min.js";
export const FINCRA_INLINE_SCRIPT_SRC = publicAsset(FINCRA_INLINE_SCRIPT_PATH);

export type TFincraInlineCustomer = {
  name: string;
  email: string;
  phoneNumber?: string;
};

export type { TFincraCheckoutPaymentMethod } from "@/lib/payments/local-checkout-config";
export { FINCRA_INLINE_PAYMENT_METHODS } from "@/lib/payments/local-checkout-config";

export type TFincraInlineCheckoutData = {
  provider: "fincra";
  mode: "inline";
  key: string;
  amount: number;
  currency: string;
  paymentMethods: string[];
  customer: TFincraInlineCustomer;
  reference: string;
  feeBearer: FincraFeeBearer;
  metadata: Record<string, string>;
};

export type TFincraHostedCheckoutData = {
  provider: "fincra";
  mode: "hosted";
  redirectUrl: string;
};

export type TFincraInitializeOptions = {
  key: string;
  amount: number;
  currency: string;
  customer: TFincraInlineCustomer;
  reference: string;
  feeBearer: FincraFeeBearer;
  metadata: Record<string, string>;
  paymentMethods: string[];
  onSuccess: (data: { reference?: string }) => void;
  onClose: () => void;
  /** Vendored widget calls this when init fails (including a swallowed HTTP 409) and does not rethrow. */
  onFailed?: () => void;
};

export type TFincraInlineApi = {
  initialize: (options: TFincraInitializeOptions) => unknown | Promise<unknown>;
};

export type TFincraInlineLaunchResult =
  | { ok: true }
  | { ok: false; failure: TFincraInlineLaunchFailure | "already_open" };

type TWindowWithFincra = Window & { Fincra?: TFincraInlineApi };

export const buildFincraInlineCheckoutData = (params: {
  publicKey: string;
  amountMinor: bigint;
  currency: string;
  paymentMethods: readonly string[];
  customer: { name: string; email: string; phoneNumber?: string | null };
  reference: string;
  feeBearer: FincraFeeBearer;
  metadata: Record<string, string>;
}): TFincraInlineCheckoutData => {
  const phone = params.customer.phoneNumber?.trim();
  const customer: TFincraInlineCustomer = {
    name: params.customer.name,
    email: params.customer.email,
  };
  if (phone) customer.phoneNumber = phone;
  return {
    provider: "fincra",
    mode: "inline",
    key: params.publicKey,
    amount: fincraMinorToMajorNumber(params.amountMinor),
    currency: params.currency.trim().toUpperCase(),
    paymentMethods: [...params.paymentMethods],
    customer,
    reference: params.reference,
    feeBearer: params.feeBearer,
    metadata: params.metadata,
  };
};

export const toFincraInitializeOptions = (
  data: TFincraInlineCheckoutData,
  hooks: {
    onSuccess: TFincraInitializeOptions["onSuccess"];
    onClose: TFincraInitializeOptions["onClose"];
    onFailed?: TFincraInitializeOptions["onFailed"];
  },
): TFincraInitializeOptions => ({
  key: data.key,
  amount: data.amount,
  currency: data.currency,
  customer: data.customer,
  reference: data.reference,
  feeBearer: data.feeBearer,
  metadata: data.metadata,
  paymentMethods: [...data.paymentMethods],
  onSuccess: hooks.onSuccess,
  onClose: hooks.onClose,
  ...(hooks.onFailed ? { onFailed: hooks.onFailed } : {}),
});

const FINCRA_WIDGET_SELECTOR = ".fc--dist--modal, .fc--modal-content, .fc--loader";

/** Drop a leftover Fincra modal so the next initialize is not rejected with `null`. */
export const removeLeftoverFincraWidgetDom = (root: ParentNode): void => {
  root.querySelectorAll(FINCRA_WIDGET_SELECTOR).forEach((node) => node.remove());
};

/**
 * Hide the shell after a failed init. The widget schedules its own close; emptying the
 * content lets that close run, and the next launch removes whatever is left.
 */
export const concealFincraWidgetShell = (root: ParentNode): void => {
  root.querySelectorAll(".fc--modal-content, .fc--loader").forEach((node) => node.remove());
  root.querySelectorAll(".fc--dist--modal").forEach((node) => {
    if (!(node instanceof HTMLElement)) return;
    node.style.display = "none";
    node.replaceChildren();
  });
};

let trackedMessageListener: EventListener | null = null;

export const releaseFincraInlineMessageListener = (): void => {
  if (typeof window === "undefined" || !trackedMessageListener) return;
  window.removeEventListener("message", trackedMessageListener);
  trackedMessageListener = null;
};

const requestUrl = (input: RequestInfo | URL): string => {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
};

const withFincraLaunchObservers = async (
  observers: {
    onStatus: (status: number) => void;
    onCloseTimer: (id: ReturnType<typeof setTimeout>) => void;
    onMessageListener: (listener: EventListener) => void;
  },
  run: () => Promise<void>,
): Promise<void> => {
  if (typeof window === "undefined") {
    await run();
    return;
  }

  const originalAdd = window.addEventListener;
  const originalFetch = window.fetch;
  const originalSetTimeout = window.setTimeout;

  window.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
    if (type === "message" && typeof listener === "function") {
      observers.onMessageListener(listener);
    }
    return originalAdd.call(window, type, listener, options);
  }) as typeof window.addEventListener;

  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await originalFetch.call(window, input, init);
    if (requestUrl(input).includes("/api/payments")) observers.onStatus(response.status);
    return response;
  }) as typeof window.fetch;

  window.setTimeout = ((handler: TimerHandler, timeout?: number) => {
    const id = Reflect.apply(originalSetTimeout, window, [handler, timeout]) as ReturnType<typeof setTimeout>;
    if (timeout === 2000) observers.onCloseTimer(id);
    return id;
  }) as unknown as typeof window.setTimeout;

  try {
    await run();
  } finally {
    window.addEventListener = originalAdd;
    window.setTimeout = originalSetTimeout;
    window.fetch = originalFetch;
  }
};

let widgetOpen = false;
const openedInlineReferences = new Set<string>();

export const isFincraInlineWidgetOpen = (): boolean => widgetOpen;

export const claimFincraInlineReference = (reference: string): boolean => {
  if (openedInlineReferences.has(reference)) return false;
  openedInlineReferences.add(reference);
  return true;
};

export const hasFincraInlineReferenceBeenOpened = (reference: string): boolean =>
  openedInlineReferences.has(reference);

export const initializeFincraInlineCheckout = async (
  api: TFincraInlineApi,
  data: TFincraInlineCheckoutData,
  hooks: { onSuccess: TFincraInitializeOptions["onSuccess"]; onClose: TFincraInitializeOptions["onClose"] },
): Promise<TFincraInlineLaunchResult> => {
  if (widgetOpen) return { ok: false, failure: "already_open" };
  if (typeof document !== "undefined") removeLeftoverFincraWidgetDom(document);
  releaseFincraInlineMessageListener();
  widgetOpen = true;

  let onFailed = false;
  let httpStatus: number | null = null;
  let thrown: unknown = null;
  let returned: unknown = undefined;
  const closeTimers: ReturnType<typeof setTimeout>[] = [];

  try {
    await withFincraLaunchObservers(
      {
        onStatus: (status) => {
          httpStatus = status;
        },
        onCloseTimer: (id) => {
          closeTimers.push(id);
        },
        onMessageListener: (listener) => {
          if (trackedMessageListener && trackedMessageListener !== listener) {
            window.removeEventListener("message", trackedMessageListener);
          }
          trackedMessageListener = listener;
        },
      },
      async () => {
        returned = await api.initialize(
          toFincraInitializeOptions(data, {
            onSuccess: (payload) => {
              widgetOpen = false;
              releaseFincraInlineMessageListener();
              hooks.onSuccess(payload);
            },
            onClose: () => {
              widgetOpen = false;
              releaseFincraInlineMessageListener();
              hooks.onClose();
            },
            onFailed: () => {
              onFailed = true;
              widgetOpen = false;
            },
          }),
        );
      },
    );
  } catch (error) {
    thrown = error;
    widgetOpen = false;
  }

  const classified = classifyFincraInlineLaunch({ returned, thrown, httpStatus, onFailed });
  if (!classified.ok) {
    widgetOpen = false;
    releaseFincraInlineMessageListener();
    if (typeof window !== "undefined") {
      for (const id of closeTimers) window.clearTimeout(id);
    }
    if (typeof document !== "undefined") concealFincraWidgetShell(document);
    return classified;
  }
  return { ok: true };
};

export const getFincraInlineApi = (): TFincraInlineApi | null => {
  if (typeof window === "undefined") return null;
  const api = (window as TWindowWithFincra).Fincra;
  return api && typeof api.initialize === "function" ? api : null;
};

let inflightLoad: Promise<TFincraInlineApi> | null = null;

export const loadFincraInlineScript = (): Promise<TFincraInlineApi> => {
  const existing = getFincraInlineApi();
  if (existing) return Promise.resolve(existing);
  if (typeof document === "undefined") {
    return Promise.reject(new Error("Fincra inline script requires a browser"));
  }
  if (inflightLoad) return inflightLoad;

  inflightLoad = new Promise<TFincraInlineApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = FINCRA_INLINE_SCRIPT_SRC;
    script.async = true;
    script.onload = () => {
      const api = getFincraInlineApi();
      if (!api) {
        inflightLoad = null;
        reject(new Error("Fincra inline script loaded but Fincra is unavailable"));
        return;
      }
      resolve(api);
    };
    script.onerror = () => {
      inflightLoad = null;
      reject(new Error("Fincra inline script failed to load"));
    };
    document.head.appendChild(script);
  });

  return inflightLoad;
};

export const resetFincraInlineScriptLoaderForTests = (): void => {
  inflightLoad = null;
};

/** Drop a launch that never became usable so a later hosted checkout can proceed. */
export const releaseFincraInlineLaunch = (): void => {
  widgetOpen = false;
  releaseFincraInlineMessageListener();
  if (typeof document !== "undefined") concealFincraWidgetShell(document);
};

export const resetFincraInlineWidgetLockForTests = (): void => {
  widgetOpen = false;
  openedInlineReferences.clear();
  releaseFincraInlineMessageListener();
};
