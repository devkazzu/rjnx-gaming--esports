import type { MetadataRoute } from "next";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { news, teams, tournaments } from "@/db/schema";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";

/** Sitemap generated from live database records. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = config.appUrl.replace(/\/$/, "");
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}/`, lastModified: now, changeFrequency: "hourly", priority: 1 },
    { url: `${base}/tournaments`, lastModified: now, changeFrequency: "hourly", priority: 0.95 },
    { url: `${base}/matches`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${base}/leaderboard`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/teams`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${base}/news`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${base}/android`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: `${base}/android/build`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/register`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${base}/login`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    ...["about", "rules", "faq", "privacy", "terms", "contact"].map((slug) => ({
      url: `${base}/info/${slug}`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),
  ];

  const [tournamentRows, newsRows, teamRows] = await Promise.all([
    db
      .select({ slug: tournaments.slug, updatedAt: tournaments.updatedAt })
      .from(tournaments)
      .where(inArray(tournaments.status, ["published", "registration_open", "registration_closed", "live", "completed"]))
      .limit(500),
    db.select({ slug: news.slug, updatedAt: news.updatedAt }).from(news).where(eq(news.status, "published")).limit(500),
    db.select({ id: teams.id, updatedAt: teams.updatedAt }).from(teams).where(eq(teams.status, "active")).limit(500),
  ]);

  return [
    ...staticRoutes,
    ...tournamentRows.map((t) => ({ url: `${base}/tournaments/${t.slug}`, lastModified: t.updatedAt ?? now, changeFrequency: "daily" as const, priority: 0.85 })),
    ...newsRows.map((n) => ({ url: `${base}/news/${n.slug}`, lastModified: n.updatedAt ?? now, changeFrequency: "weekly" as const, priority: 0.6 })),
    ...teamRows.map((t) => ({ url: `${base}/teams/${t.id}`, lastModified: t.updatedAt ?? now, changeFrequency: "weekly" as const, priority: 0.6 })),
  ];
}
