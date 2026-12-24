import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteFooter } from "@/components/site-shell";
import { Avatar, Badge, Button, ToastProvider } from "@/components/ui";
import { IconBell, IconChart, IconGamepad, IconHome, IconLifebuoy, IconLock, IconLogout, IconSettings, IconShield, IconTrophy, IconUsers } from "@/components/icons";
import { getSessionUser } from "@/lib/rbac";
import { unreadCount } from "@/lib/notify";

export const dynamic = "force-dynamic";

const NAV = [
  { href: "/dashboard", label: "Overview", icon: IconHome },
  { href: "/dashboard/matches", label: "My matches", icon: IconGamepad },
  { href: "/dashboard/tournaments", label: "My tournaments", icon: IconTrophy },
  { href: "/dashboard/teams", label: "Teams", icon: IconUsers },
  { href: "/dashboard/achievements", label: "Achievements", icon: IconShield },
  { href: "/dashboard/notifications", label: "Notifications", icon: IconBell },
  { href: "/dashboard/support", label: "Support", icon: IconLifebuoy },
  { href: "/dashboard/profile", label: "Player profile", icon: IconChart },
  { href: "/dashboard/security", label: "Security", icon: IconLock },
];

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/dashboard");

  const unread = await unreadCount(user.id);

  if (user.status === "suspended") {
    return (
      <div className="grid min-h-screen place-items-center px-6">
        <div className="max-w-lg rounded-2xl border border-red-500/40 bg-red-950/25 p-8 text-center">
          <IconLock size={30} className="mx-auto text-red-400" />
          <h1 className="mt-4 font-display text-xl font-bold uppercase tracking-[0.14em] text-white">Account suspended</h1>
          <p className="mt-3 text-sm text-red-200/90">
            Your competitive access is disabled by the integrity team. You can still sign out or appeal by email.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href="/info/contact"><Button variant="outline" size="sm">Appeal instructions</Button></Link>
            <form action="/api/auth/logout" method="post"><Button variant="ghost" size="sm" icon={<IconLogout size={13} />}>Sign out</Button></form>
          </div>
        </div>
      </div>
    );
  }

  const profile = user.profile;

  return (
    <ToastProvider>
      <div className="min-h-screen">
        <header className="sticky top-0 z-40 border-b border-rjnx-line bg-rjnx-void/92 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-md border border-rjnx-red/40 bg-rjnx-red/10 text-rjnx-red"><IconTrophy size={18} /></span>
              <span className="leading-none">
                <span className="block font-display text-sm font-bold uppercase tracking-[0.22em] text-white">RJNX</span>
                <span className="block font-display text-[9px] uppercase tracking-[0.3em] text-rjnx-red">Player dashboard</span>
              </span>
            </Link>
            <div className="ml-auto flex items-center gap-2">
              {user.isStaff ? (
                <Link href="/admin" className="hidden rounded-md border border-rjnx-red/40 bg-rjnx-red/10 px-3 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-rjnx-red hover:bg-rjnx-red/20 md:block">
                  Command center
                </Link>
              ) : null}
              <Link href="/tournaments" className="hidden rounded-md border border-rjnx-line bg-white/[0.03] px-3 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] text-white hover:border-rjnx-red/50 sm:block">
                Find events
              </Link>
              <Link href="/dashboard/notifications" className="relative rounded-md border border-rjnx-line bg-white/[0.03] p-2 text-rjnx-muted hover:text-white" aria-label="Notifications">
                <IconBell size={16} />
                {unread > 0 ? <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rjnx-red px-1 font-display text-[9px] font-bold text-white">{unread > 9 ? "9+" : unread}</span> : null}
              </Link>
              <div className="flex items-center gap-2 rounded-md border border-rjnx-line bg-white/[0.03] px-2.5 py-1.5">
                <Avatar name={profile?.username ?? "Player"} src={profile?.avatarUrl} size={24} />
                <span className="hidden leading-tight sm:block">
                  <span className="block font-display text-xs font-semibold text-white">{profile?.username ?? "Player"}</span>
                  <span className="block font-mono text-[9px] text-rjnx-muted">{profile?.playerId ?? "—"}</span>
                </span>
              </div>
            </div>
          </div>
        </header>

        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[230px_1fr]">
          <aside className="lg:sticky lg:top-20 lg:self-start">
            <nav className="scrollbar-none flex gap-1.5 overflow-x-auto rounded-xl border border-rjnx-line bg-rjnx-black/50 p-2 lg:flex-col lg:overflow-visible" aria-label="Dashboard">
              {NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.1em] text-rjnx-muted transition-colors hover:bg-white/5 hover:text-white"
                  >
                    <Icon size={15} className="text-rjnx-red/80" />
                    {item.label}
                    {item.href === "/dashboard/notifications" && unread > 0 ? <Badge tone="border-rjnx-red/40 bg-rjnx-red/10 text-rjnx-red">{unread}</Badge> : null}
                  </Link>
                );
              })}
              <form action="/api/auth/logout" method="post" className="mt-auto hidden lg:block">
                <button type="submit" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.1em] text-rjnx-muted transition-colors hover:bg-red-950/40 hover:text-red-300">
                  <IconLogout size={15} /> Sign out
                </button>
              </form>
            </nav>
            <div className="mt-4 hidden rounded-xl border border-rjnx-line bg-rjnx-black/50 p-4 lg:block">
              <p className="font-display text-[10px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Rating</p>
              <p className="mt-1 font-display text-2xl font-bold text-white">{profile?.rating ?? 1000}</p>
              <p className="mt-1 text-[11px] text-rjnx-muted">{profile?.rankTier ?? "Unranked"}{profile?.globalRank ? ` · Global #${profile.globalRank}` : ""}</p>
              <form action="/api/auth/logout" method="post" className="mt-4 flex items-center gap-2 text-[11px] text-rjnx-muted">
                <IconSettings size={12} /> <a href="/dashboard/security" className="hover:text-white">Session & security</a>
              </form>
            </div>
          </aside>

          <main id="main" className="min-w-0">{children}</main>
        </div>

        <SiteFooter />
      </div>
    </ToastProvider>
  );
}
