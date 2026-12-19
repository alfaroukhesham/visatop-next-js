import type { MetadataRoute } from "next";
import { appHref } from "@/lib/app-href";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin/", "/apply/applications/", "/visa-processing/apply/applications/"],
    },
    sitemap: appHref("/sitemap.xml"),
  };
}
