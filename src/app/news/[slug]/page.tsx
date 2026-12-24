import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { news } from "@/db/schema";
import { SiteFooter, SiteNav } from "@/components/site-shell";
import { Badge, Card } from "@/components/ui";
import { formatDate, relativeTime } from "@/lib/format";
import { getChrome } from "@/lib/server-data";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const [article] = await db.select({ title: news.title, excerpt: news.excerpt }).from(news).where(and(eq(news.slug, slug), eq(news.status, "published"))).limit(1);
  return article ? { title: article.title, description: article.excerpt ?? article.title, openGraph: { title: article.title, description: article.excerpt ?? undefined } } : { title: "Article not found" };
}

export default async function NewsArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [article] = await db.select().from(news).where(and(eq(news.slug, slug), eq(news.status, "published"))).limit(1);
  if (!article) notFound();

  await db.update(news).set({ views: sql`${news.views} + 1` }).where(eq(news.id, article.id));
  const chrome = await getChrome();
  const related = await db.select({ id: news.id, slug: news.slug, title: news.title, excerpt: news.excerpt, publishedAt: news.publishedAt }).from(news).where(and(eq(news.status, "published"), ne(news.id, article.id))).orderBy(desc(news.publishedAt)).limit(3);

  return (
    <div className="min-h-screen">
      <SiteNav me={chrome.me} unread={chrome.unread} />
      <main id="main" className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <nav className="mb-6 flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-rjnx-muted">
          <Link href="/news" className="hover:text-white">News</Link><span>/</span><span className="truncate text-white">{article.slug}</span>
        </nav>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {(article.tags ?? []).map((tag) => <Badge key={tag}>{tag}</Badge>)}
          <span className="text-[11px] uppercase tracking-[0.16em] text-rjnx-muted">{relativeTime(article.publishedAt)}</span>
        </div>
        <h1 className="font-display text-[clamp(1.8rem,4.5vw,3rem)] font-bold uppercase leading-[1.05] tracking-tight text-white">{article.title}</h1>
        <p className="mt-4 text-sm text-rjnx-muted">By {article.authorName} · {formatDate(article.publishedAt)} · {article.views + 1} views</p>
        {article.coverImage ? <img src={article.coverImage} alt="" className="mt-6 w-full rounded-xl border border-rjnx-line object-cover" /> : null}
        <article className="mt-8 space-y-5">
          {article.body.split("\n").filter(Boolean).map((para, i) => (
            <p key={i} className="text-base leading-relaxed text-rjnx-white/85">{para}</p>
          ))}
        </article>

        {related.length ? (
          <section className="mt-14">
            <h2 className="mb-4 font-display text-sm font-bold uppercase tracking-[0.16em] text-white">More from the newsroom</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              {related.map((r) => (
                <Link key={r.id} href={`/news/${r.slug}`}>
                  <Card className="h-full p-4 transition-colors hover:border-rjnx-red/50">
                    <p className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">{formatDate(r.publishedAt)}</p>
                    <p className="mt-2 font-display text-sm font-semibold leading-snug text-white">{r.title}</p>
                    <p className="mt-2 line-clamp-3 text-xs text-rjnx-muted">{r.excerpt}</p>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        ) : null}
      </main>
      <SiteFooter socials={chrome.socials} />
    </div>
  );
}
