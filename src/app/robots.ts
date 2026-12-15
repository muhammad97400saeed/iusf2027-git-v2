import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/en/admin", "/ar/admin", "/api/", "/auth/"] }],
    sitemap: `${env.siteUrl}/sitemap.xml`,
  };
}
