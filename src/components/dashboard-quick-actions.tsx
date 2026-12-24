"use client";

import Link from "next/link";
import { IconBolt, IconGamepad, IconPlus, IconTrophy, IconUsers } from "./icons";

export function DashboardQuickActions({ hasTeam }: { hasTeam: boolean }) {
  const actions = [
    { href: "/tournaments", label: "Find tournaments", icon: <IconTrophy size={14} /> },
    { href: "/dashboard/matches", label: "Match center", icon: <IconGamepad size={14} /> },
    { href: "/leaderboard", label: "Leaderboard", icon: <IconBolt size={14} /> },
    { href: hasTeam ? "/dashboard/teams" : "/dashboard/teams", label: hasTeam ? "Manage team" : "Create team", icon: <IconUsers size={14} /> },
    { href: "/dashboard/profile", label: "Edit profile", icon: <IconPlus size={14} /> },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {actions.map((a) => (
        <Link
          key={a.label}
          href={a.href}
          className="inline-flex items-center gap-2 rounded-lg border border-rjnx-line-2 bg-rjnx-black/60 px-3.5 py-2 font-display text-[11px] font-semibold uppercase tracking-[0.12em] text-white transition-colors hover:border-rjnx-red hover:text-rjnx-red"
        >
          <span className="text-rjnx-red">{a.icon}</span>
          {a.label}
        </Link>
      ))}
    </div>
  );
}
