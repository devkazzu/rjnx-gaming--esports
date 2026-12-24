import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { news } from "@/db/schema";
import { SiteFooter, SiteNav } from "@/components/site-shell";
import { Badge, Card, EmptyState, SectionHeading } from "@/components/ui";
import { formatDate, relativeTime } from "@/lib/format";
import { getChrome, getLatestAnnouncements } from "@/lib/server-data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "News & announcements", description: "RJNX GAMING ESPORTS newsroom: tournament announcements, patch notes and competitive updates." };

export default async function NewsPage() {
  const [chrome, articles, announcements] = await Promise.all([
    getChrome(),
    db.select().from(news).where(eq(news.status, "published")).orderBy(desc(news.publishedAt)).limit(40),
    getLatestAnnouncements(8),
  ]);
  const [lead, ...rest] = articles;

  return (
    <div className="min-h-screen">
      <SiteNav me={chrome.me} unread={chrome.unread} />
      <main id="main" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <SectionHeading eyebrow="Newsroom" title="News & announcements" subtitle="Official tournament news, integrity updates and platform announcements from the RJNX team." />

        {lead ? (
          <Link href={`/news/${lead.slug}`}>
            <Card className="group mb-8 overflow-hidden">
              <div className="grid md:grid-cols-[1.2fr_1fr]">
                <div className="relative h-52 overflow-hidden border-b border-rjnx-line bg-gradient-to-br from-rjnx-red/25 via-rjnx-panel to-rjnx-black md:h-full md:border-b-0 md:border-r">
                  <div className="grid-bg absolute inset-0 opacity-50" />
                  {lead.coverImage ? <img src={lead.coverImage} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70 transition-transform duration-500 group-hover:scale-105" /> : null}
                </div>
                <div className="p-7">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="border-rjnx-red/40 bg-rjnx-red/10 text-rjnx-red">Featured</Badge>
                    <span className="text-[11px] uppercase tracking-[0.16em] text-rjnx-muted">{relativeTime(lead.publishedAt)}</span>
                  </div>
                  <h2 className="mt-3 font-display text-2xl font-bold uppercase leading-tight text-white transition-colors group-hover:text-rjnx-red">{lead.title}</h2>
                  <p className="mt-3 text-sm leading-relaxed text-rjnx-muted">{lead.excerpt}</p>
                  <p className="mt-5 text-[11px] uppercase tracking-[0.16em] text-rjnx-muted">{lead.authorName} · {formatDate(lead.publishedAt)} · {lead.views} views</p>
                </div>
              </div>
            </Card>
          </Link>
        ) : null}

        <div className="grid gap-8 lg:grid-cols-[1.7fr_1fr]">
          <div className="grid gap-5 sm:grid-cols-2">
            {rest.map((article) => (
              <Link key={article.id} href={`/news/${article.slug}`}>
                <Card className="group flex h-full flex-col overflow-hidden transition-colors hover:border-rjnx-red/50">
                  <div className="h-28 border-b border-rjnx-line bg-gradient-to-br from-rjnx-panel-2 via-rjnx-black to-rjnx-red/12">
                    {article.coverImage ? <img src={article.coverImage} alt="" className="h-full w-full object-cover opacity-75" /> : null}
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <p className="text-[11px] uppercase tracking-[0.16em] text-rjnx-muted">{relativeTime(article.publishedAt)} · {article.authorName}</p>
                    <h3 className="mt-2 font-display text-base font-bold leading-snug text-white transition-colors group-hover:text-rjnx-red">{article.title}</h3>
                    <p className="mt-2 line-clamp-3 text-sm text-rjnx-muted">{article.excerpt}</p>
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {(article.tags ?? []).map((tag) => <Badge key={tag}>{tag}</Badge>)}
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
            {articles.length === 0 ? <EmptyState title="No articles published yet" description="News and announcements will appear here." /> : null}
          </div>

          <aside>
            <Card className="p-5">
              <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Announcements</h3>
              <ul className="mt-4 space-y-3">
                {announcements.map((a) => (
                  <li key={a.id} className="rounded-lg border border-rjnx-line bg-rjnx-black/40 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone={a.priority === "critical" ? "border-rjnx-red/40 bg-rjnx-red/10 text-rjnx-red" : undefined}>{a.priority}</Badge>
                      <span className="text-[10px] uppercase tracking-[0.14em] text-rjnx-muted">{relativeTime(a.publishedAt)}</span>
                    </div>
                    <p className="mt-2 font-display text-sm font-semibold text-white">{a.title}</p>
                    <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-rjnx-muted">{a.body}</p>
                  </li>
                ))}
                {announcements.length === 0 ? <li className="text-xs text-rjnx-muted">No active announcements.</li> : null}
              </ul>
            </Card>
          </aside>
        </div>
      </main>
      <SiteFooter socials={chrome.socials} />
    </div>
  );
}
