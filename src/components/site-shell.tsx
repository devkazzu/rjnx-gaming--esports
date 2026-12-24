"use client";

/** Public site chrome: sticky nav with live tournament ticker, footer, mobile menu. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconAndroid, IconBell, IconMenu, IconTrophy, IconUser, IconX } from "./icons";
import { Avatar, Button } from "./ui";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/tournaments", label: "Tournaments" },
  { href: "/matches", label: "Match Center" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/teams", label: "Teams" },
  { href: "/news", label: "News" },
  { href: "/info/about", label: "About" },
  { href: "/info/contact", label: "Contact" },
];

type Me = { profile: { username: string; avatarUrl: string | null; playerId: string } | null; isStaff: boolean } | null;

export function SiteNav({ me, unread = 0 }: { me: Me; unread?: number }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  return (
    <header className={`sticky top-0 z-40 transition-all ${scrolled ? "border-b border-rjnx-line bg-rjnx-void/92 backdrop-blur-xl" : "border-b border-transparent bg-transparent"}`}>
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="group flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-md border border-rjnx-red/40 bg-gradient-to-br from-rjnx-red/25 to-transparent text-rjnx-red transition-transform group-hover:scale-105">
            <IconTrophy size={18} />
          </span>
          <span className="leading-none">
            <span className="block font-display text-sm font-bold uppercase tracking-[0.22em] text-white">RJNX</span>
            <span className="block font-display text-[9px] uppercase tracking-[0.3em] text-rjnx-red">Gaming Esports</span>
          </span>
        </Link>

        <nav className="ml-4 hidden items-center gap-1 lg:flex" aria-label="Primary">
          {NAV.map((item) => {
            const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-md px-3 py-2 font-display text-xs font-semibold uppercase tracking-[0.14em] transition-colors ${
                  active ? "bg-rjnx-red/12 text-rjnx-red" : "text-rjnx-muted hover:bg-white/5 hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {me ? (
            <>
              <Link href="/dashboard/notifications" className="relative rounded-md border border-rjnx-line bg-white/[0.03] p-2 text-rjnx-muted transition-colors hover:text-white" aria-label="Notifications">
                <IconBell size={16} />
                {unread > 0 ? (
                  <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rjnx-red px-1 font-display text-[9px] font-bold text-white">{unread > 9 ? "9+" : unread}</span>
                ) : null}
              </Link>
              <Link href="/dashboard" className="hidden items-center gap-2 rounded-md border border-rjnx-line bg-white/[0.03] px-2.5 py-1.5 transition-colors hover:border-rjnx-red/50 sm:flex">
                <Avatar name={me.profile?.username ?? "Player"} src={me.profile?.avatarUrl} size={22} />
                <span className="font-display text-xs font-semibold uppercase tracking-wide text-white">{me.profile?.username ?? "Player"}</span>
              </Link>
              {me.isStaff ? (
                <Link href="/admin" className="hidden rounded-md border border-rjnx-red/40 bg-rjnx-red/10 px-3 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-rjnx-red hover:bg-rjnx-red/20 md:block">
                  Command Center
                </Link>
              ) : null}
            </>
          ) : (
            <>
              <Link href="/login" className="hidden rounded-md px-3 py-2 font-display text-xs font-semibold uppercase tracking-[0.14em] text-rjnx-muted transition-colors hover:text-white sm:block">
                Sign in
              </Link>
              <Link href="/register">
                <Button size="sm">Join now</Button>
              </Link>
            </>
          )}
          <button
            onClick={() => setOpen((v) => !v)}
            className="rounded-md border border-rjnx-line bg-white/[0.03] p-2 text-rjnx-muted lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
          >
            {open ? <IconX size={18} /> : <IconMenu size={18} />}
          </button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-rjnx-line bg-rjnx-void/98 px-4 py-3 backdrop-blur-xl lg:hidden">
          <nav className="grid gap-1" aria-label="Mobile">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} className="rounded-md px-3 py-2.5 font-display text-sm font-semibold uppercase tracking-[0.12em] text-rjnx-muted hover:bg-white/5 hover:text-white">
                {item.label}
              </Link>
            ))}
            <Link href={me ? "/dashboard" : "/login"} className="mt-1 flex items-center gap-2 rounded-md border border-rjnx-line px-3 py-2.5 font-display text-sm font-semibold uppercase tracking-[0.12em] text-white">
              <IconUser size={15} /> {me ? "Player dashboard" : "Sign in"}
            </Link>
            <Link href="/android" className="flex items-center gap-2 rounded-md px-3 py-2.5 font-display text-sm font-semibold uppercase tracking-[0.12em] text-rjnx-mint">
              <IconAndroid size={15} /> Android app
            </Link>
          </nav>
        </div>
      ) : null}
    </header>
  );
}

export function SiteFooter({ socials }: { socials?: Record<string, string> }) {
  return (
    <footer className="mt-24 border-t border-rjnx-line bg-rjnx-black/70">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-2 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <p className="font-display text-lg font-bold uppercase tracking-[0.2em] text-white">RJNX Gaming Esports</p>
          <p className="mt-2 font-display text-xs uppercase tracking-[0.3em] text-rjnx-red">Play. Compete. Conquer.</p>
          <p className="mt-4 max-w-md text-sm text-rjnx-muted">
            A competitive gaming ecosystem with verified results, private match rooms, real rankings and staffed refereeing across six titles.
          </p>
          <p className="mt-4 font-display text-xs uppercase tracking-[0.2em] text-rjnx-muted">Be savage. Not average.</p>
        </div>
        <div>
          <p className="mb-3 font-display text-[11px] font-semibold uppercase tracking-[0.2em] text-white">Compete</p>
          <ul className="space-y-2 text-sm text-rjnx-muted">
            <li><Link href="/tournaments" className="hover:text-rjnx-red">Tournaments</Link></li>
            <li><Link href="/matches" className="hover:text-rjnx-red">Match center</Link></li>
            <li><Link href="/leaderboard" className="hover:text-rjnx-red">Leaderboard</Link></li>
            <li><Link href="/teams" className="hover:text-rjnx-red">Teams</Link></li>
            <li><Link href="/android" className="hover:text-rjnx-red">Android app</Link></li>
          </ul>
        </div>
        <div>
          <p className="mb-3 font-display text-[11px] font-semibold uppercase tracking-[0.2em] text-white">Community</p>
          <ul className="space-y-2 text-sm text-rjnx-muted">
            {Object.entries(socials ?? {})
              .filter(([, url]) => Boolean(url))
              .map(([name, url]) => (
                <li key={name}>
                  <a href={url} target="_blank" rel="noreferrer noopener" className="capitalize hover:text-rjnx-purple">
                    {name}
                  </a>
                </li>
              ))}
            <li><Link href="/info/faq" className="hover:text-rjnx-purple">Help center</Link></li>
            <li><Link href="/dashboard/support" className="hover:text-rjnx-purple">Support tickets</Link></li>
          </ul>
        </div>
        <div>
          <p className="mb-3 font-display text-[11px] font-semibold uppercase tracking-[0.2em] text-white">Platform</p>
          <ul className="space-y-2 text-sm text-rjnx-muted">
            <li><Link href="/info/about" className="hover:text-rjnx-red">About</Link></li>
            <li><Link href="/info/rules" className="hover:text-rjnx-red">Competition rules</Link></li>
            <li><Link href="/info/faq" className="hover:text-rjnx-red">FAQ</Link></li>
            <li><Link href="/info/privacy" className="hover:text-rjnx-red">Privacy policy</Link></li>
            <li><Link href="/info/terms" className="hover:text-rjnx-red">Terms &amp; conditions</Link></li>
            <li><Link href="/info/contact" className="hover:text-rjnx-red">Contact</Link></li>
            <li><Link href="/api/docs" className="hover:text-rjnx-red">API documentation</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-rjnx-line/70 px-4 py-5 text-center text-xs text-rjnx-muted sm:px-6">
        © {new Date().getFullYear()} RJNX GAMING ESPORTS. All rights reserved.
        {socials ? (
          <span className="ml-3 inline-flex gap-3">
            {Object.entries(socials)
              .filter(([, v]) => Boolean(v))
              .map(([name, url]) => (
                <a key={name} href={url} target="_blank" rel="noreferrer noopener" className="uppercase tracking-[0.14em] hover:text-rjnx-red">
                  {name}
                </a>
              ))}
          </span>
        ) : null}
      </div>
    </footer>
  );
}
