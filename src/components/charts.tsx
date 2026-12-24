/** Dependency-free SVG charts for the admin command center. */
import { formatDate } from "@/lib/format";

export function BarChart({ data, height = 160, tone = "#9b55ff", valueSuffix = "" }: { data: Array<{ label: string; value: number }>; height?: number; tone?: string; valueSuffix?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (!data.length) return <p className="py-8 text-center text-xs text-rjnx-muted">No data in this window</p>;
  return (
    <div className="w-full">
      <div className="flex items-end gap-1.5" style={{ height }}>
        {data.map((d) => (
          <div key={d.label} className="group flex h-full flex-1 flex-col items-center justify-end gap-1">
            <span className="font-display text-[10px] font-semibold text-rjnx-muted opacity-0 transition-opacity group-hover:opacity-100">
              {d.value}
              {valueSuffix}
            </span>
            <div
              className="w-full rounded-t-sm transition-all duration-500"
              style={{ height: `${Math.max(3, (d.value / max) * (height - 28))}px`, background: `linear-gradient(180deg, ${tone} 0%, ${tone}33 100%)` }}
              title={`${d.label}: ${d.value}${valueSuffix}`}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-1.5">
        {data.map((d) => (
          <span key={d.label} className="flex-1 truncate text-center text-[9px] uppercase tracking-wide text-rjnx-muted/70">
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function DonutChart({ data, size = 168 }: { data: Array<{ label: string; value: number; color?: string }>; size?: number }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  const palette = ["#9b55ff", "#ff79c6", "#47d7ac", "#ffc94a", "#6c2bd9", "#a99bb8"];
  const radius = size / 2 - 14;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#2a1648" strokeWidth="14" />
        {total > 0 &&
          data.map((d, i) => {
            const portion = d.value / total;
            const dash = portion * circumference;
            const circle = (
              <circle
                key={d.label}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={d.color ?? palette[i % palette.length]}
                strokeWidth="14"
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-offset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
                strokeLinecap="butt"
              />
            );
            offset += dash;
            return circle;
          })}
        <text x="50%" y="47%" textAnchor="middle" className="fill-white font-display" style={{ fontSize: 26, fontWeight: 700 }}>
          {total}
        </text>
        <text x="50%" y="60%" textAnchor="middle" className="fill-rjnx-muted" style={{ fontSize: 9, letterSpacing: 1.5 }}>
          TOTAL
        </text>
      </svg>
      <ul className="flex-1 space-y-1.5">
        {data.map((d, i) => (
          <li key={d.label} className="flex items-center justify-between gap-3 text-xs">
            <span className="flex items-center gap-2 text-rjnx-muted">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: d.color ?? palette[i % palette.length] }} />
              {d.label}
            </span>
            <span className="font-display font-semibold text-white">
              {d.value} <span className="text-rjnx-muted/70">({total ? Math.round((d.value / total) * 100) : 0}%)</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Sparkline({ values, tone = "#9b55ff", height = 42 }: { values: number[]; tone?: string; height?: number }) {
  if (values.length < 2) return <div style={{ height }} className="text-center text-[10px] text-rjnx-muted">insufficient data</div>;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${height - ((v - min) / span) * (height - 6) - 3}`).join(" ");
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
      <polyline points={points} fill="none" stroke={tone} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <polyline points={`0,${height} ${points} 100,${height}`} fill={`${tone}22`} stroke="none" />
    </svg>
  );
}

export function TimeSeries({ rows, label = "count" }: { rows: Array<{ day: string; n: number }>; label?: string }) {
  const byDay = new Map(rows.map((r) => [r.day, r.n]));
  const days: Array<{ label: string; value: number }> = [];
  for (let i = 13; i >= 0; i -= 1) {
    const date = new Date(Date.now() - i * 86400_000);
    const key = date.toISOString().slice(0, 10);
    days.push({ label: formatDate(key, { day: "2-digit", month: "2-digit" }).replace(",", ""), value: Number(byDay.get(key) ?? 0) });
  }
  return <BarChart data={days} valueSuffix={` ${label}`} />;
}
