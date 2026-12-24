"use client";

/**
 * RJNX design system primitives. Premium competitive esports aesthetic:
 * charcoal glass panels, red/white accents, sparing neon, clipped corners.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import Link from "next/link";
import { IconAlert, IconCheck, IconInfo, IconX } from "./icons";
import { countdownParts, statusTone, STATUS_LABELS } from "@/lib/format";

/* --------------------------------- Button -------------------------------- */

type ButtonVariant = "primary" | "secondary" | "ghost" | "outline" | "danger" | "neon";
type ButtonSize = "sm" | "md" | "lg";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-gradient-to-b from-rjnx-red to-rjnx-red-deep text-white shadow-[0_10px_30px_-12px_rgba(155,85,255,0.8)] hover:brightness-110 border border-red-400/30",
  secondary: "bg-rjnx-panel-2 text-rjnx-white border border-rjnx-line hover:border-rjnx-red/60 hover:bg-rjnx-panel",
  ghost: "bg-transparent text-rjnx-muted hover:text-rjnx-white hover:bg-white/5 border border-transparent",
  outline: "bg-transparent text-rjnx-white border border-rjnx-line-2 hover:border-rjnx-red hover:text-rjnx-red",
  danger: "bg-red-950/60 text-red-200 border border-red-500/40 hover:bg-red-900/60",
  neon: "bg-cyan-400/10 text-cyan-200 border border-cyan-400/40 hover:bg-cyan-400/20",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-4 py-2.5 text-sm",
  lg: "px-6 py-3.5 text-base",
};

type CommonButtonProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  icon?: ReactNode;
};

function buttonClasses({ variant = "primary", size = "md", fullWidth, loading }: CommonButtonProps, className?: string) {
  return [
    "inline-flex items-center justify-center gap-2 rounded-lg font-display font-semibold uppercase tracking-[0.08em] transition-all duration-200",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rjnx-red/70 focus-visible:ring-offset-2 focus-visible:ring-offset-rjnx-void",
    "disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.985]",
    VARIANTS[variant],
    SIZES[size],
    fullWidth ? "w-full" : "",
    loading ? "opacity-80" : "",
    className ?? "",
  ].join(" ");
}

export function Button({
  variant,
  size,
  loading,
  fullWidth,
  icon,
  className,
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & CommonButtonProps) {
  return (
    <button className={buttonClasses({ variant, size, fullWidth, loading }, className)} disabled={disabled || loading} {...props}>
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  );
}

export function LinkButton({
  href,
  variant,
  size,
  fullWidth,
  icon,
  className,
  children,
}: { href: string; className?: string } & CommonButtonProps & { children: ReactNode }) {
  const inner = (
    <>
      {icon}
      {children}
    </>
  );
  if (href.startsWith("http")) {
    return (
      <a href={href} target="_blank" rel="noreferrer noopener" className={buttonClasses({ variant, size, fullWidth }, className)}>
        {inner}
      </a>
    );
  }
  return (
    <Link href={href} className={buttonClasses({ variant, size, fullWidth }, className)}>
      {inner}
    </Link>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white ${className}`}
      aria-hidden="true"
    />
  );
}

/* ---------------------------------- Card --------------------------------- */

export function Card({
  children,
  className = "",
  glow = false,
  id,
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  glow?: boolean;
  id?: string;
  as?: "div" | "section" | "article" | "li";
}) {
  return (
    <Tag
      id={id}
      className={`glass rounded-xl ${glow ? "shadow-[0_0_0_1px_rgba(155,85,255,0.28),0_20px_50px_-30px_rgba(155,85,255,0.55)]" : ""} ${className}`}
    >
      {children}
    </Tag>
  );
}

export function CardHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-rjnx-line/80 px-5 py-4">
      <div>
        <h3 className="font-display text-base font-semibold uppercase tracking-[0.1em] text-rjnx-white">{title}</h3>
        {subtitle ? <p className="mt-1 text-xs text-rjnx-muted">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function SectionHeading({ eyebrow, title, subtitle, align = "left" }: { eyebrow?: string; title: ReactNode; subtitle?: string; align?: "left" | "center" }) {
  return (
    <div className={`mb-8 ${align === "center" ? "text-center" : ""}`}>
      {eyebrow ? (
        <p className="mb-2 font-display text-xs font-semibold uppercase tracking-[0.35em] text-rjnx-red">{eyebrow}</p>
      ) : null}
      <h2 className="font-display text-2xl font-bold uppercase tracking-tight text-white sm:text-3xl">{title}</h2>
      {subtitle ? <p className={`mt-3 max-w-2xl text-sm text-rjnx-muted ${align === "center" ? "mx-auto" : ""}`}>{subtitle}</p> : null}
    </div>
  );
}

/* --------------------------------- Badge --------------------------------- */

export function Badge({ children, tone, className = "" }: { children: ReactNode; tone?: string; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-display text-[11px] font-semibold uppercase tracking-[0.12em] ${tone ?? "border-rjnx-line-2 bg-white/5 text-rjnx-muted"} ${className}`}>
      {children}
    </span>
  );
}

export function StatusPill({ status, label }: { status: string; label?: string }) {
  return <Badge tone={statusTone(status)}>{label ?? STATUS_LABELS[status] ?? status}</Badge>;
}

export function LiveDot() {
  return <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rjnx-red opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-rjnx-red" /></span>;
}

/* --------------------------------- Inputs -------------------------------- */

export function Field({ label, hint, error, required, children }: { label: string; hint?: string; error?: string | null; required?: boolean; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center gap-1 font-display text-[11px] font-semibold uppercase tracking-[0.16em] text-rjnx-muted">
        {label}
        {required ? <span className="text-rjnx-red">*</span> : null}
      </span>
      {children}
      {hint && !error ? <span className="mt-1 block text-xs text-rjnx-muted/80">{hint}</span> : null}
      {error ? (
        <span className="mt-1 flex items-center gap-1 text-xs text-red-400">
          <IconAlert size={12} /> {error}
        </span>
      ) : null}
    </label>
  );
}

const inputBase =
  "w-full rounded-lg border bg-rjnx-black/70 px-3.5 py-2.5 text-sm text-rjnx-white placeholder:text-rjnx-muted/60 transition-colors focus:border-rjnx-purple focus:outline-none focus:ring-1 focus:ring-rjnx-purple/60 disabled:opacity-50";

export function Input({ className = "", invalid, ...props }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input className={`${inputBase} ${invalid ? "border-red-500/70" : "border-rjnx-line-2"} ${className}`} {...props} />;
}

export function Textarea({ className = "", ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${inputBase} border-rjnx-line-2 min-h-[110px] ${className}`} {...props} />;
}

export function Select({ className = "", children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`${inputBase} border-rjnx-line-2 appearance-none bg-[length:14px] ${className}`} {...props}>
      {children}
    </select>
  );
}

/* --------------------------------- States -------------------------------- */

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton rounded-lg ${className}`} />;
}

export function TableSkeleton({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-2 p-4">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
          {Array.from({ length: cols }).map((__, c) => (
            <Skeleton key={c} className="h-8" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-rjnx-line-2 bg-rjnx-black/40 px-6 py-14 text-center">
      <div className="text-rjnx-red/70">{icon ?? <IconInfo size={28} />}</div>
      <p className="font-display text-sm font-semibold uppercase tracking-[0.14em] text-rjnx-white">{title}</p>
      {description ? <p className="max-w-md text-sm text-rjnx-muted">{description}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-red-500/30 bg-red-950/20 px-6 py-10 text-center">
      <IconAlert size={26} className="text-red-400" />
      <p className="text-sm text-red-200">{message}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

/* ---------------------------------- Modal -------------------------------- */

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;
  const widths = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl" };
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div className={`glass-strong relative w-full ${widths[size]} animate-[rise_0.25s_ease-out] rounded-2xl shadow-2xl`}>
        <div className="flex items-start justify-between gap-4 border-b border-rjnx-line px-5 py-4">
          <div>
            <h3 className="font-display text-base font-semibold uppercase tracking-[0.1em] text-white">{title}</h3>
            {description ? <p className="mt-1 text-xs text-rjnx-muted">{description}</p> : null}
          </div>
          <button onClick={onClose} className="rounded-md p-1.5 text-rjnx-muted transition-colors hover:bg-white/5 hover:text-white" aria-label="Close dialog">
            <IconX size={18} />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-rjnx-line px-5 py-4">{footer}</div> : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  tone = "danger",
  onConfirm,
  onCancel,
  loading,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: "danger" | "primary";
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
          <Button variant={tone === "danger" ? "danger" : "primary"} size="sm" onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-sm text-rjnx-muted">{message}</p>
    </Modal>
  );
}

/* --------------------------------- Toasts -------------------------------- */

type Toast = { id: number; tone: "success" | "error" | "info"; message: string };
const ToastContext = createContext<{ push: (message: string, tone?: Toast["tone"]) => void }>({ push: () => undefined });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((message: string, tone: Toast["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, tone, message }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4200);
  }, []);
  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[80] flex w-[min(92vw,360px)] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2 rounded-lg border px-4 py-3 text-sm shadow-xl backdrop-blur animate-[rise_0.2s_ease-out] ${
              t.tone === "success"
                ? "border-emerald-500/40 bg-[#0d2a24]/85 text-emerald-100"
                : t.tone === "error"
                  ? "border-red-500/40 bg-[#2a0d1a]/90 text-red-100"
                  : "border-rjnx-line-2 bg-rjnx-panel/95 text-rjnx-white"
            }`}
          >
            <span className="mt-0.5">{t.tone === "success" ? <IconCheck size={15} /> : t.tone === "error" ? <IconAlert size={15} /> : <IconInfo size={15} />}</span>
            <span className="flex-1">{t.message}</span>
            <button onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))} className="text-white/50 hover:text-white" aria-label="Dismiss">
              <IconX size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

/* --------------------------------- Stats --------------------------------- */

export function Stat({ label, value, hint, tone = "default", icon }: { label: string; value: ReactNode; hint?: string; tone?: "default" | "red" | "mint" | "gold"; icon?: ReactNode }) {
  const tones = {
    default: "text-white",
    red: "text-rjnx-red",
    mint: "text-rjnx-mint",
    gold: "text-rjnx-gold",
  };
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-[11px] font-semibold uppercase tracking-[0.16em] text-rjnx-muted">{label}</p>
        {icon ? <span className="text-rjnx-red/70">{icon}</span> : null}
      </div>
      <p className={`mt-2 font-display text-2xl font-bold ${tones[tone]}`}>{value}</p>
      {hint ? <p className="mt-1 text-xs text-rjnx-muted/80">{hint}</p> : null}
    </Card>
  );
}

export function ProgressBar({ value, max = 100, tone = "red" }: { value: number; max?: number; tone?: "red" | "mint" | "gold" }) {
  const pct = max <= 0 ? 0 : Math.min(100, Math.round((value / max) * 100));
  const tones = { red: "bg-rjnx-red", mint: "bg-rjnx-mint", gold: "bg-rjnx-gold" };
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
      <div className={`h-full rounded-full ${tones[tone]} transition-all duration-500`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Avatar({ name, src, size = 40, className = "" }: { name: string; src?: string | null; size?: number; className?: string }) {
  const initials = name
    .split(/[\s_.-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  if (src) {
    return <img src={src} alt={name} width={size} height={size} className={`rounded-lg border border-rjnx-line-2 object-cover ${className}`} style={{ width: size, height: size }} />;
  }
  return (
    <span
      className={`inline-flex items-center justify-center rounded-lg border border-rjnx-red/30 bg-gradient-to-br from-rjnx-panel-2 to-rjnx-black font-display font-bold text-rjnx-red ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      aria-label={name}
    >
      {initials || "RJ"}
    </span>
  );
}

/* --------------------------------- Tabs ---------------------------------- */

export function Tabs<T extends string>({ tabs, active, onChange }: { tabs: Array<{ key: T; label: string; count?: number }>; active: T; onChange: (key: T) => void }) {
  return (
    <div className="scrollbar-none flex gap-1 overflow-x-auto rounded-lg border border-rjnx-line bg-rjnx-black/50 p-1">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          onClick={() => onChange(tab.key)}
          className={`whitespace-nowrap rounded-md px-3.5 py-2 font-display text-xs font-semibold uppercase tracking-[0.12em] transition-colors ${
            active === tab.key ? "bg-rjnx-red text-white" : "text-rjnx-muted hover:bg-white/5 hover:text-white"
          }`}
        >
          {tab.label}
          {typeof tab.count === "number" ? <span className="ml-1.5 opacity-70">{tab.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------- Countdown ------------------------------- */

export function Countdown({ target, labels = true }: { target: string | Date; labels?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const date = typeof target === "string" ? new Date(target) : target;
  const diff = date.getTime() - now;
  const parts = countdownParts(date);
  if (!parts) return null;
  if (diff <= 0) {
    return <span className="font-display text-sm font-bold uppercase tracking-[0.14em] text-rjnx-mint">Live now</span>;
  }
  const cells = [
    { value: parts.days, label: "days" },
    { value: parts.hours, label: "hrs" },
    { value: parts.minutes, label: "min" },
    { value: parts.seconds, label: "sec" },
  ];
  return (
    <div className="flex gap-1.5">
      {cells.map((c) => (
        <div key={c.label} className="min-w-[46px] rounded-md border border-rjnx-line-2 bg-rjnx-black/70 px-2 py-1 text-center">
          <p className="font-display text-sm font-bold text-white tabular-nums">{String(c.value).padStart(2, "0")}</p>
          {labels ? <p className="text-[9px] uppercase tracking-[0.12em] text-rjnx-muted">{c.label}</p> : null}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------ Copy button ------------------------------ */

export function CopyButton({ value, label = "Copy", tone = "outline" }: { value: string; label?: string; tone?: ButtonVariant }) {
  const [copied, setCopied] = useState(false);
  const { push } = useToast();
  return (
    <Button
      variant={tone}
      size="sm"
      icon={copied ? <IconCheck size={13} /> : undefined}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          push("Copied to clipboard", "success");
          setTimeout(() => setCopied(false), 1800);
        } catch {
          push("Clipboard access blocked by the browser", "error");
        }
      }}
    >
      {copied ? "Copied" : label}
    </Button>
  );
}

/* --------------------------------- Table --------------------------------- */

export function DataTable<T>({
  columns,
  rows,
  keyFor,
  empty = "Nothing to show yet",
  onRowClick,
}: {
  columns: Array<{ key: string; label: string; render: (row: T) => ReactNode; className?: string }>;
  rows: T[];
  keyFor: (row: T, index: number) => string;
  empty?: string;
  onRowClick?: (row: T) => void;
}) {
  if (!rows.length) return <EmptyState title={empty} />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr className="border-b border-rjnx-line bg-white/[0.02]">
            {columns.map((c) => (
              <th key={c.key} className={`px-4 py-3 text-left font-display text-[11px] font-semibold uppercase tracking-[0.14em] text-rjnx-muted ${c.className ?? ""}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={keyFor(row, i)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={`border-b border-rjnx-line/60 transition-colors hover:bg-white/[0.03] ${onRowClick ? "cursor-pointer" : ""}`}
            >
              {columns.map((c) => (
                <td key={c.key} className={`px-4 py-3 align-middle text-rjnx-white/90 ${c.className ?? ""}`}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------- Pagination ------------------------------ */

export function Pagination({ page, limit, total, onChange }: { page: number; limit: number; total: number; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-rjnx-line px-4 py-3 text-xs text-rjnx-muted">
      <span>
        Page {page} of {pages} · {total} records
      </span>
      <div className="flex gap-1.5">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          Prev
        </Button>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = "Search…", onSubmit }: { value: string; onChange: (v: string) => void; placeholder?: string; onSubmit?: () => void }) {
  return (
    <form
      className="relative flex-1"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.();
      }}
    >
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${inputBase} border-rjnx-line-2 pl-9`}
        aria-label={placeholder}
      />
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-rjnx-muted">
        <IconSearchGlyph />
      </span>
    </form>
  );
}

function IconSearchGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.2-3.2" />
    </svg>
  );
}
