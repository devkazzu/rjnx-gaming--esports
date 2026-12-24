/** Shared presentation helpers (isomorphic — safe on server and client). */

export function formatDate(value: string | Date | null | undefined, opts?: Intl.DateTimeFormatOptions) {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", opts ?? { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

export function formatDateTime(value: string | Date | null | undefined) {
  return formatDate(value, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function formatTime(value: string | Date | null | undefined) {
  return formatDate(value, { hour: "2-digit", minute: "2-digit" });
}

export function relativeTime(value: string | Date | null | undefined) {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["year", 31536000000],
    ["month", 2592000000],
    ["day", 86400000],
    ["hour", 3600000],
    ["minute", 60000],
  ];
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (const [unit, ms] of units) {
    if (abs >= ms) return rtf.format(Math.round(diff / ms), unit);
  }
  return rtf.format(Math.round(diff / 1000), "second");
}

export function countdownParts(target: string | Date | null | undefined) {
  if (!target) return null;
  const date = typeof target === "string" ? new Date(target) : target;
  const diff = date.getTime() - Date.now();
  if (diff <= 0) return { done: true, days: 0, hours: 0, minutes: 0, seconds: 0, label: "LIVE" };
  return {
    done: false,
    days: Math.floor(diff / 86400000),
    hours: Math.floor((diff % 86400000) / 3600000),
    minutes: Math.floor((diff % 3600000) / 60000),
    seconds: Math.floor((diff % 60000) / 1000),
    label: `${Math.floor(diff / 86400000)}d ${Math.floor((diff % 86400000) / 3600000)}h`,
  };
}

export function formatNumber(value: number | string | null | undefined) {
  if (value === null || value === undefined) return "0";
  const numeric = typeof value === "string" ? Number(value.replace(/[^0-9.-]/g, "")) : value;
  if (Number.isNaN(numeric)) return String(value);
  return new Intl.NumberFormat("en-US").format(numeric);
}

export function formatPrize(value: number | null | undefined) {
  if (!value) return "Free entry";
  return `$${formatNumber(value)}`;
}

export function winRate(wins: number, played: number) {
  if (!played) return 0;
  return Math.round((wins / played) * 1000) / 10;
}

export function initials(name: string) {
  return name
    .split(/[\s_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
}

export const MODE_LABELS: Record<string, string> = {
  solo: "Solo",
  duo: "Duo",
  squad: "Squad",
  custom: "Custom",
};

export const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  published: "Published",
  registration_open: "Registration open",
  registration_closed: "Registration closed",
  live: "Live",
  completed: "Completed",
  cancelled: "Cancelled",
  archived: "Archived",
  scheduled: "Scheduled",
  awaiting_results: "Awaiting results",
  disputed: "Disputed",
  submitted: "Submitted",
  verified: "Verified",
  rejected: "Rejected",
  pending: "Pending",
  approved: "Approved",
  waitlisted: "Waitlisted",
  open: "Open",
  investigating: "Investigating",
  upheld: "Upheld",
  overturned: "Overturned",
  closed: "Closed",
  active: "Active",
  suspended: "Suspended",
};

export function statusTone(status: string): string {
  const map: Record<string, string> = {
    live: "text-rjnx-pink border-rjnx-pink/45 bg-rjnx-pink/12",
    registration_open: "text-rjnx-success border-rjnx-success/45 bg-rjnx-success/12",
    approved: "text-rjnx-success border-rjnx-success/45 bg-rjnx-success/12",
    verified: "text-rjnx-success border-rjnx-success/45 bg-rjnx-success/12",
    published: "text-rjnx-success border-rjnx-success/45 bg-rjnx-success/12",
    active: "text-rjnx-success border-rjnx-success/45 bg-rjnx-success/12",
    completed: "text-rjnx-muted border-rjnx-line-2 bg-white/5",
    submitted: "text-rjnx-purple border-rjnx-purple/45 bg-rjnx-purple/12",
    pending: "text-rjnx-gold border-rjnx-gold/45 bg-rjnx-gold/12",
    waitlisted: "text-rjnx-gold border-rjnx-gold/45 bg-rjnx-gold/12",
    open: "text-rjnx-gold border-rjnx-gold/45 bg-rjnx-gold/12",
    investigating: "text-rjnx-gold border-rjnx-gold/45 bg-rjnx-gold/12",
    disputed: "text-rjnx-danger border-rjnx-danger/45 bg-rjnx-danger/12",
    rejected: "text-rjnx-danger border-rjnx-danger/45 bg-rjnx-danger/12",
    suspended: "text-rjnx-danger border-rjnx-danger/45 bg-rjnx-danger/12",
    cancelled: "text-rjnx-muted border-rjnx-line-2 bg-white/5",
    draft: "text-rjnx-muted border-rjnx-line-2 bg-white/5",
    archived: "text-rjnx-muted border-rjnx-line-2 bg-white/5",
    upheld: "text-rjnx-purple border-rjnx-purple/45 bg-rjnx-purple/12",
    overturned: "text-rjnx-danger border-rjnx-danger/45 bg-rjnx-danger/12",
    closed: "text-rjnx-muted border-rjnx-line-2 bg-white/5",
  };
  return map[status] ?? "text-rjnx-muted border-rjnx-line-2 bg-white/5";
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "")
    .slice(0, 80);
}
