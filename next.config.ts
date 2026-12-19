import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import { buildSentryWebpackPluginOptions } from "./lib/observability/sentry-build";

/**
 * Next.js 16+ blocks cross-origin access to `/_next/*` dev assets (e.g. webpack-hmr /
 * Turbopack) unless the page's host is allowlisted. Opening the app via ngrok triggers
 * that unless the tunnel hostname is listed here.
 *
 * Add your current ngrok host below (update when the subdomain changes), or leave the
 * array empty if `BETTER_AUTH_URL` / `NEXT_PUBLIC_APP_URL` already use that URL — those
 * hosts are merged in automatically from env.
 *
 * @see https://nextjs.org/docs/app/api-reference/config/next-config-js/allowedDevOrigins
 */
const EXPLICIT_ALLOWED_DEV_ORIGINS: string[] = [
  "delois-preartistic-quincy.ngrok-free.dev",
  "192.168.1.144",
  // Droplet + domains (for dev assets / HMR when accessed via reverse proxy)
  "138.68.184.84",
  "visatop.com",
  "www.visatop.com",
  "app-staging.visatop.com",
];

function collectAllowedDevOriginsFromEnv(): string[] {
  const hosts = new Set<string>();
  const addHostname = (raw?: string) => {
    if (!raw?.trim()) return;
    try {
      hosts.add(new URL(raw.trim()).hostname.toLowerCase());
    } catch {
      /* ignore invalid URLs */
    }
  };

  addHostname(process.env.BETTER_AUTH_URL);
  addHostname(process.env.NEXT_PUBLIC_APP_URL);

  for (const part of process.env.ALLOWED_DEV_ORIGINS?.split(",") ?? []) {
    const t = part.trim();
    if (!t) continue;
    if (t.includes("://")) addHostname(t);
    else hosts.add(t.toLowerCase());
  }

  return [...hosts];
}

function mergeAllowedDevOrigins(): string[] {
  const merged = new Set<string>();
  for (const h of EXPLICIT_ALLOWED_DEV_ORIGINS) {
    const t = h.trim().toLowerCase();
    if (t) merged.add(t);
  }
  for (const h of collectAllowedDevOriginsFromEnv()) {
    merged.add(h);
  }
  return [...merged];
}

const devTunnelHosts =
  process.env.NODE_ENV === "development" ? mergeAllowedDevOrigins() : [];

/** Hashed CSS/JS/fonts under `.next/static`. Clarity replays fetch these cross-origin. */
const NEXT_STATIC_ASSET_HEADERS = [
  { key: "Access-Control-Allow-Origin", value: "*" },
];

const nextConfig: NextConfig = {
  basePath: "/visa-processing",
  output: "standalone",
  async headers() {
    // Later matching sources override earlier ones for the same header key.
    // Default to noindex so 404s / unknown routes are not invited to index.
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
      },
      {
        source: "/",
        headers: [{ key: "X-Robots-Tag", value: "index, follow" }],
      },
      {
        source: "/sign-in",
        headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
      },
      {
        source: "/sign-in/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
      },
      {
        source: "/sign-up",
        headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
      },
      {
        source: "/sign-up/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
      },
      {
        source: "/apply/track",
        headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
      },
      {
        source: "/apply/track/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
      },
      {
        source: "/apply/applications/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        source: "/admin/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      // Next prefixes `source` with `basePath` unless `basePath: false`.
      // Cover both `/visa-processing/_next/static/*` and `/_next/static/*`.
      {
        source: "/_next/static/:path*",
        headers: NEXT_STATIC_ASSET_HEADERS,
      },
      {
        source: "/_next/static/:path*",
        basePath: false,
        headers: NEXT_STATIC_ASSET_HEADERS,
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
        pathname: "/**",
      },
    ],
  },
  // Node-only native deps used by server routes (OCR / image + PDF normalization).
  // Keeping them external avoids Turbopack trying to bundle their native bindings.
  serverExternalPackages: [
    "sharp",
    "pdfjs-dist",
    "@google/genai",
    "@napi-rs/canvas",
    "heic-convert",
    "heic-decode",
    "libheif-js",
    "@opentelemetry/sdk-node",
    "@opentelemetry/auto-instrumentations-node",
    "@opentelemetry/exporter-trace-otlp-http",
  ],
  // Combine PR #19 (PDF worker) and PR #20 (HEIC WASM) tracing includes.
  // Do not overwrite one object with the other.
  // pdfjs Node "fake worker" does `import("./pdf.worker.mjs")`. Standalone tracing
  // otherwise copies only `pdf.mjs` (serverExternalPackages) and valid PDFs 400.
  // heic-decode / libheif-js are transitive. Under pnpm they live in
  // node_modules/.pnpm/<pkg>@<ver>/..., not as top-level node_modules/<pkg>.
  outputFileTracingIncludes: {
    "/*": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"],
    "/api/applications/*/documents/upload": [
      // Only the real package directories. Nested globs like
      // `.pnpm/heic-convert@*/node_modules/heic-decode/**` point at pnpm
      // symlinks; Next `mkdir`s those paths and races with ENOENT (build
      // still succeeds, then assert-heic-standalone fails). `pnpm run build`
      // copies the decoder via scripts/copy-heic-standalone.mjs afterward.
      "./node_modules/heic-convert/**/*",
      "./node_modules/.pnpm/heic-convert@*/node_modules/heic-convert/**/*",
      "./node_modules/.pnpm/heic-decode@*/node_modules/heic-decode/**/*",
      "./node_modules/.pnpm/libheif-js@*/node_modules/libheif-js/**/*",
      "./node_modules/.pnpm/jpeg-js@*/node_modules/jpeg-js/**/*",
      "./node_modules/.pnpm/pngjs@*/node_modules/pngjs/**/*",
    ],
  },
  experimental: {
    serverActions: {
      allowedOrigins: [
        "visatop.com",
        "www.visatop.com",
        "app-staging.visatop.com",
      ],
    },
  },
  ...(devTunnelHosts.length > 0
    ? { allowedDevOrigins: devTunnelHosts }
    : {}),
};

export default withSentryConfig(nextConfig, buildSentryWebpackPluginOptions());
