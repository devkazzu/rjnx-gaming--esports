import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Avatar, Badge, Button, ToastProvider } from "@/components/ui";
import {
  IconActivity, IconAlert, IconBell, IconChart, IconClipboard, IconClock, IconGamepad, IconGlobe,
  IconLifebuoy, IconLock, IconLogout, IconSettings, IconShield, IconTrophy, IconUsers, IconWallet,
} from "@/components/icons";
import { getSessionUser, PERMISSIONS, can } from "@/lib/rbac";
import { unreadCount } from "@/lib/notify";

export const dynamic = "force-dynamic";

type NavItem = { href: string; label: string; icon: typeof IconChart; permission?: keyof typeof PERMISSIONS };

const NAV: Array<{ group: string; items: NavItem[] }> = [
  {
    group: "Overview",
    items: [
      { href: "/admin", label: "Dashboard", icon: IconChart },
      { href: "/admin/analytics", label: "Platform analytics", icon: IconActivity, permission: "ANALYTICS_VIEW" },
      { href: "/admin/health", label: "System health", icon: IconShield, permission: "ANALYTICS_VIEW" },
    ],
  },
  {
    group: "Tournament operations",
    items: [
      { href: "/admin/tournaments", label: "Tournaments", icon: IconTrophy, permission: "TOURNAMENT_VIEW_ALL" },
      { href: "/admin/registrations", label: "Registrations & slots", icon: IconClipboard, permission: "REGISTRATION_MANAGE" },
      { href: "/admin/matches", label: "Matches & rooms", icon: IconGamepad, permission: "MATCH_UPDATE" },
      { href: "/admin/brackets", label: "Brackets & standings", icon: IconTrophy, permission: "BRACKET_MANAGE" },
    ],
  },
  {
    group: "Competitive operations",
    items: [
      { href: "/admin/results", label: "Result verification", icon: IconShield, permission: "RESULT_REVIEW" },
      { href: "/admin/disputes", label: "Disputes", icon: IconAlert, permission: "DISPUTE_MANAGE" },
      { href: "/admin/reports", label: "Reports", icon: IconAlert, permission: "REPORT_MANAGE" },
      { href: "/admin/leaderboard", label: "Leaderboard control", icon: IconChart, permission: "RESULT_PUBLISH" },
    ],
  },
  {
    group: "People",
    items: [
      { href: "/admin/players", label: "Players", icon: IconUsers, permission: "PLAYER_VIEW_ALL" },
      { href: "/admin/teams", label: "Teams", icon: IconUsers, permission: "PLAYER_VIEW_ALL" },
    ],
  },
  {
    group: "Content & communication",
    items: [
      { href: "/admin/content", label: "Content", icon: IconGlobe, permission: "CONTENT_MANAGE" },
      { href: "/admin/announcements", label: "Announcements & push", icon: IconBell, permission: "CONTENT_MANAGE" },
      { href: "/admin/support", label: "Support tickets", icon: IconLifebuoy, permission: "SUPPORT_MANAGE" },
      { href: "/admin/outbox", label: "Email outbox", icon: IconBell, permission: "OUTBOX_VIEW" },
    ],
  },
  {
    group: "Financial operations",
    items: [
      { href: "/admin/finance", label: "Transactions & prizes", icon: IconWallet, permission: "FINANCE_VIEW" },
    ],
  },
  {
    group: "System & security",
    items: [
      { href: "/admin/staff", label: "Roles & permissions", icon: IconLock, permission: "STAFF_MANAGE" },
      { href: "/admin/sessions", label: "Sessions", icon: IconClock, permission: "SESSION_MANAGE" },
      { href: "/admin/security", label: "Security events", icon: IconShield, permission: "AUDIT_VIEW" },
      { href: "/admin/audit", label: "Audit log", icon: IconClipboard, permission: "AUDIT_VIEW" },
      { href: "/admin/settings", label: "System settings", icon: IconSettings, permission: "SETTINGS_MANAGE" },
    ],
  },
];

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/admin");
  if (!user.isStaff) {
    return (
      <div className="grid min-h-screen place-items-center px-6">
        <div className="max-w-lg rounded-2xl border border-red-500/40 bg-red-950/25 p-8 text-center">
          <IconLock size={30} className="mx-auto text-red-400" />
          <h1 className="mt-4 font-display text-xl font-bold uppercase tracking-[0.14em] text-white">Staff access required</h1>
          <p className="mt-3 text-sm text-red-200/90">
            Your account does not hold a staff role. Role checks are performed server side against the database — client claims are ignored.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link href="/dashboard"><Button variant="outline" size="sm">Player dashboard</Button></Link>
            <form action="/api/auth/logout" method="post"><Button variant="ghost" size="sm">Sign out</Button></form>
          </div>
        </div>
      </div>
    );
  }

  const unread = await unreadCount(user.id);

  return (
    <ToastProvider>
      <div className="min-h-screen lg:grid lg:grid-cols-[250px_1fr]">
        <aside className="border-b border-rjnx-line bg-rjnx-black/70 lg:min-h-screen lg:border-b-0 lg:border-r">
          <div className="flex h-16 items-center gap-2.5 border-b border-rjnx-line px-4">
            <span className="grid h-9 w-9 place-items-center rounded-md border border-rjnx-red/40 bg-rjnx-red/10 text-rjnx-red"><IconShield size={18} /></span>
            <span className="leading-none">
              <span className="block font-display text-sm font-bold uppercase tracking-[0.2em] text-white">RJNX</span>
              <span className="block font-display text-[9px] uppercase tracking-[0.28em] text-rjnx-red">Command center</span>
            </span>
            <Link href="/" className="ml-auto font-display text-[10px] uppercase tracking-[0.16em] text-rjnx-muted hover:text-white">Site</Link>
          </div>

          <nav className="scrollbar-none flex gap-1 overflow-x-auto p-2 lg:block lg:overflow-visible lg:p-3" aria-label="Admin">
            {NAV.map((group) => (
              <div key={group.group} className="mb-3 shrink-0 lg:mb-4">
                <p className="hidden px-3 pb-2 font-display text-[10px] font-bold uppercase tracking-[0.22em] text-rjnx-muted/70 lg:block">{group.group}</p>
                <ul className="flex gap-1 lg:block lg:space-y-0.5">
                  {group.items
                    .filter((item) => !item.permission || can(user, PERMISSIONS[item.permission]))
                    .map((item) => {
                      const Icon = item.icon;
                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            className="flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2.5 font-display text-xs font-semibold uppercase tracking-[0.08em] text-rjnx-muted transition-colors hover:bg-white/5 hover:text-white"
                          >
                            <Icon size={15} className="text-rjnx-red/80" />
                            {item.label}
                          </Link>
                        </li>
                      );
                    })}
                </ul>
              </div>
            ))}
            <div className="hidden border-t border-rjnx-line px-3 pt-3 lg:block">
              <div className="flex items-center gap-2">
                <Avatar name={user.profile?.username ?? "Staff"} src={user.profile?.avatarUrl} size={30} />
                <div className="min-w-0">
                  <p className="truncate font-display text-xs font-semibold text-white">{user.profile?.username ?? "Staff"}</p>
                  <p className="truncate text-[10px] text-rjnx-muted">{user.email}</p>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {user.roles.map((r) => <Badge key={r} tone="border-rjnx-red/40 bg-rjnx-red/10 text-rjnx-red">{r.replace("_", " ")}</Badge>)}
              </div>
              <form action="/api/auth/logout" method="post" className="mt-3">
                <button type="submit" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-display text-xs font-semibold uppercase tracking-[0.08em] text-rjnx-muted hover:bg-red-950/40 hover:text-red-300">
                  <IconLogout size={14} /> Sign out
                </button>
              </form>
              {unread > 0 ? <Link href="/dashboard/notifications" className="mt-2 block px-3 text-[11px] text-rjnx-muted hover:text-white">{unread} unread notifications</Link> : null}
            </div>
          </nav>
        </aside>

        <main id="main" className="min-w-0 px-4 py-8 sm:px-6 lg:px-8">{children}</main>
      </div>
    </ToastProvider>
  );
}
