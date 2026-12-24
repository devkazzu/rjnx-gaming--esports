import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { pages } from "@/db/schema";
import { SiteFooter, SiteNav } from "@/components/site-shell";
import { Card } from "@/components/ui";
import { FaqAccordion } from "@/components/home-islands";
import { getChrome, getFaqs } from "@/lib/server-data";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  if (slug === "faq") return { title: "Frequently asked questions", description: "Answers about registration, room credentials, result verification and rankings." };
  const [page] = await db.select({ title: pages.title, metaDescription: pages.metaDescription }).from(pages).where(eq(pages.slug, slug)).limit(1);
  return page ? { title: page.title, description: page.metaDescription ?? page.title } : { title: "Page not found" };
}

const SIDEBAR = [
  { slug: "about", label: "About RJNX" },
  { slug: "rules", label: "Competition rules" },
  { slug: "faq", label: "FAQ" },
  { slug: "privacy", label: "Privacy policy" },
  { slug: "terms", label: "Terms & conditions" },
  { slug: "contact", label: "Contact & support" },
];

export default async function InfoPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const chrome = await getChrome();

  if (slug === "faq") {
    const faqs = await getFaqs();
    return (
      <Shell chrome={chrome} title="Frequently asked questions" eyebrow="Support">
        <FaqAccordion items={faqs.map((f) => ({ id: f.id, question: f.question, answer: f.answer, category: f.category }))} />
      </Shell>
    );
  }

  const [page] = await db.select().from(pages).where(eq(pages.slug, slug)).limit(1);
  if (!page || page.status !== "published") notFound();

  return (
    <Shell chrome={chrome} title={page.title} eyebrow="Platform" updated={page.updatedAt}>
      <Card className="p-6 sm:p-8">
        <div className="space-y-5">
          {page.body.split("\n").filter(Boolean).map((para, i) => (
            <p key={i} className="whitespace-pre-line text-sm leading-relaxed text-rjnx-white/85 sm:text-base">{para}</p>
          ))}
        </div>
      </Card>
    </Shell>
  );
}

function Shell({ chrome, title, eyebrow, updated, children }: { chrome: Awaited<ReturnType<typeof getChrome>>; title: string; eyebrow: string; updated?: Date; children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <SiteNav me={chrome.me} unread={chrome.unread} />
      <main id="main" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
          <aside>
            <Card className="p-3 lg:sticky lg:top-20">
              <p className="px-2 pb-2 font-display text-[10px] font-bold uppercase tracking-[0.2em] text-rjnx-red">{eyebrow}</p>
              <ul className="space-y-1">
                {SIDEBAR.map((item) => (
                  <li key={item.slug}>
                    <Link href={`/info/${item.slug}`} className={`block rounded-md px-3 py-2 font-display text-xs font-semibold uppercase tracking-[0.1em] transition-colors ${item.slug === title.toLowerCase() ? "bg-rjnx-red/15 text-rjnx-red" : "text-rjnx-muted hover:bg-white/5 hover:text-white"}`}>
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </aside>
          <div>
            <h1 className="mb-2 font-display text-[clamp(1.8rem,4vw,2.6rem)] font-bold uppercase leading-tight tracking-tight text-white">{title}</h1>
            {updated ? <p className="mb-6 text-xs uppercase tracking-[0.16em] text-rjnx-muted">Last updated {updated.toISOString().slice(0, 10)}</p> : <div className="mb-6" />}
            {children}
          </div>
        </div>
      </main>
      <SiteFooter socials={chrome.socials} />
    </div>
  );
}
