"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { IconAndroid, IconChevronDown, IconLock, IconRefresh, IconShield, IconTrophy } from "./icons";
import { Button, Card, Countdown } from "./ui";

export function FaqAccordion({ items }: { items: Array<{ id: string; question: string; answer: string; category: string }> }) {
  const [open, setOpen] = useState<string | null>(items[0]?.id ?? null);
  return (
    <div className="grid gap-2">
      {items.map((item) => {
        const isOpen = open === item.id;
        return (
          <Card key={item.id} className="overflow-hidden">
            <button
              onClick={() => setOpen(isOpen ? null : item.id)}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
              aria-expanded={isOpen}
            >
              <span className="font-display text-sm font-semibold uppercase tracking-[0.08em] text-white">{item.question}</span>
              <IconChevronDown size={16} className={`shrink-0 text-rjnx-red transition-transform ${isOpen ? "rotate-180" : ""}`} />
            </button>
            {isOpen ? (
              <p className="border-t border-rjnx-line px-5 py-4 text-sm leading-relaxed text-rjnx-muted">{item.answer}</p>
            ) : null}
          </Card>
        );
      })}
    </div>
  );
}

export function AnnouncementTicker({ items }: { items: Array<{ id: string; title: string; priority: string; publishedAt: Date | string }> }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (items.length < 2) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % items.length), 5200);
    return () => clearInterval(id);
  }, [items.length]);
  if (!items.length) return null;
  const current = items[index];
  return (
    <div className="flex items-center gap-3 overflow-hidden rounded-lg border border-rjnx-line bg-rjnx-black/60 px-4 py-2.5">
      <span className={`h-2 w-2 shrink-0 rounded-full ${current.priority === "critical" ? "bg-rjnx-red" : current.priority === "high" ? "bg-rjnx-gold" : "bg-rjnx-mint"}`} />
      <span className="font-display text-[10px] font-bold uppercase tracking-[0.22em] text-rjnx-red">Live feed</span>
      <p key={current.id} className="truncate text-sm text-rjnx-white/85 animate-[rise_0.4s_ease-out]">{current.title}</p>
      <Link href="/news" className="ml-auto hidden shrink-0 font-display text-[10px] uppercase tracking-[0.16em] text-rjnx-muted hover:text-white sm:block">
        All news
      </Link>
    </div>
  );
}

export function MatchCountdownCell({ target }: { target: string | Date }) {
  return <Countdown target={target} />;
}

export function RegisterCta({ href, open, slotsLeft, label }: { href: string; open: boolean; slotsLeft: number; label?: string }) {
  if (!open) {
    return (
      <Button variant="secondary" size="sm" disabled>
        Registration closed
      </Button>
    );
  }
  if (slotsLeft <= 0) {
    return (
      <Link href={href}>
        <Button variant="outline" size="sm">Join waitlist</Button>
      </Link>
    );
  }
  return (
    <Link href={href}>
      <Button size="sm">{label ?? "Register free"}</Button>
    </Link>
  );
}

export function HowItWorks() {
  const steps = [
    { icon: <IconTrophy size={20} />, title: "Pick a tournament", body: "Free-entry solo, duo and squad events across six titles with published rules and prize splits." },
    { icon: <IconLock size={20} />, title: "Get private room access", body: "Room ID and password are released by staff 15 minutes before drop — visible only to approved participants." },
    { icon: <IconShield size={20} />, title: "Play and submit proof", body: "Upload your scoreboard screenshot with the result. Every submission enters the verification queue." },
    { icon: <IconRefresh size={20} />, title: "Climb the real ladder", body: "Referees verify, results publish, stats and global ranks recompute automatically. Achievements unlock for real." },
  ];
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {steps.map((step, i) => (
        <Card key={step.title} className="group relative overflow-hidden p-5">
          <span className="absolute -right-4 -top-6 font-display text-7xl font-bold text-white/[0.04] transition-colors group-hover:text-rjnx-red/10">
            {i + 1}
          </span>
          <span className="mb-3 inline-grid h-10 w-10 place-items-center rounded-lg border border-rjnx-red/30 bg-rjnx-red/10 text-rjnx-red">{step.icon}</span>
          <p className="font-display text-sm font-bold uppercase tracking-[0.1em] text-white">{step.title}</p>
          <p className="mt-2 text-sm leading-relaxed text-rjnx-muted">{step.body}</p>
        </Card>
      ))}
    </div>
  );
}

export function AndroidCta() {
  return (
    <Card className="relative overflow-hidden p-8 sm:p-10" glow>
      <div className="grid-bg pointer-events-none absolute inset-0 opacity-40" />
      <div className="relative grid items-center gap-6 md:grid-cols-[1fr_auto]">
        <div>
          <p className="mb-2 inline-flex items-center gap-2 font-display text-[11px] font-semibold uppercase tracking-[0.3em] text-rjnx-mint">
            <IconAndroid size={15} /> Native Android
          </p>
          <h3 className="font-display text-2xl font-bold uppercase tracking-tight text-white sm:text-3xl">Take the arena with you</h3>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-rjnx-muted">
            The RJNX GAMING ESPORTS Android app is a real native application built with React Native + Expo: bottom navigation,
            session persistence with secure token storage, Expo push notifications for room releases and result updates, deep
            links (<code className="font-mono text-rjnx-neon">rjnxesports://</code>) and full back button support.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/android"><Button variant="primary">Build &amp; release guide</Button></Link>
            <Link href="/api/docs"><Button variant="outline">Mobile API surface</Button></Link>
          </div>
        </div>
        <div className="hidden justify-center md:flex">
          <div className="relative h-52 w-32 rounded-[22px] border border-rjnx-line-2 bg-gradient-to-b from-rjnx-panel to-rjnx-black p-2 shadow-[0_30px_70px_-40px_rgba(155,85,255,0.9)]">
            <div className="h-full w-full overflow-hidden rounded-[16px] bg-rjnx-void p-2">
              <div className="h-2 w-10 rounded-full bg-rjnx-line-2 mx-auto" />
              <div className="mt-3 space-y-2">
                <div className="h-10 rounded-md bg-gradient-to-r from-rjnx-red/60 to-transparent" />
                <div className="h-6 rounded-md bg-white/5" />
                <div className="h-6 rounded-md bg-white/5" />
                <div className="h-6 rounded-md bg-white/5" />
              </div>
              <div className="absolute bottom-3 left-3 right-3 flex justify-around rounded-lg border border-rjnx-line bg-rjnx-black/80 py-1.5">
                {[0, 1, 2, 3, 4].map((i) => (
                  <span key={i} className={`h-1.5 w-1.5 rounded-full ${i === 0 ? "bg-rjnx-red" : "bg-rjnx-line-2"}`} />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

export function RegistrationCountdown({ target, label }: { target: string | Date; label: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const date = typeof target === "string" ? new Date(target) : target;
  const diff = date.getTime() - now;
  const closed = diff <= 0;
  const cells = [
    { value: Math.max(0, Math.floor(diff / 86400000)), label: "days" },
    { value: Math.max(0, Math.floor((diff % 86400000) / 3600000)), label: "hours" },
    { value: Math.max(0, Math.floor((diff % 3600000) / 60000)), label: "mins" },
    { value: Math.max(0, Math.floor((diff % 60000) / 1000)), label: "secs" },
  ];
  return (
    <div>
      <p className="mb-2 font-display text-[10px] font-bold uppercase tracking-[0.24em] text-rjnx-pink">{label}</p>
      {closed ? (
        <p className="font-display text-sm font-bold uppercase tracking-[0.16em] text-rjnx-muted">Registration closed</p>
      ) : (
        <div className="flex gap-2">
          {cells.map((c) => (
            <div key={c.label} className="min-w-[58px] rounded-lg border border-rjnx-purple/25 bg-rjnx-card/60 px-3 py-2 text-center">
              <p className="font-display text-xl font-bold tabular-nums text-white">{String(c.value).padStart(2, "0")}</p>
              <p className="text-[9px] uppercase tracking-[0.16em] text-rjnx-muted">{c.label}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CommunityLinks({ socials }: { socials: Record<string, string> }) {
  const items = [
    { key: "discord", label: "Discord", handle: "Live lobbies, scrims and result appeals", href: socials.discord },
    { key: "telegram", label: "Telegram", handle: "Tournament alerts and registration reminders", href: socials.telegram },
    { key: "instagram", label: "Instagram", handle: "Highlights, winners and behind the scenes", href: socials.instagram },
    { key: "youtube", label: "YouTube", handle: "Match VODs and tournament recaps", href: socials.youtube },
  ].filter((item) => Boolean(item.href));

  if (!items.length) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((item) => (
        <a key={item.key} href={item.href} target="_blank" rel="noreferrer noopener">
          <Card className="group h-full p-5 transition-all hover:border-rjnx-purple/60 hover:shadow-[0_18px_50px_-30px_rgba(155,85,255,0.9)]">
            <p className="font-display text-sm font-bold uppercase tracking-[0.16em] text-white transition-colors group-hover:text-rjnx-pink">{item.label}</p>
            <p className="mt-2 text-xs leading-relaxed text-rjnx-muted">{item.handle}</p>
            <p className="mt-3 font-display text-[10px] uppercase tracking-[0.2em] text-rjnx-purple">Join →</p>
          </Card>
        </a>
      ))}
    </div>
  );
}
