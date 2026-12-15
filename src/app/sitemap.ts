import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
import { getFaculties } from "@/lib/data/public";
import { locales } from "@/lib/i18n/config";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const faculties = await getFaculties().catch(() => []);
  const paths = ["", "/faculties", "/submit/abstract", "/submit/project", ...faculties.map((f) => `/faculties/${f.slug}`)];
  return paths.flatMap((p) =>
    locales.map((l) => ({
      url: `${env.siteUrl}/${l}${p}`,
      alternates: { languages: Object.fromEntries(locales.map((x) => [x, `${env.siteUrl}/${x}${p}`])) },
    })),
  );
}
