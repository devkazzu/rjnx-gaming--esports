/** Shared RJNX design tokens — identical palette to the web design system. */
export const colors = {
  void: "#0a0714",
  black: "#0a0714",
  charcoal: "#120b20",
  panel: "#1a0f2e",
  panel2: "#2a1648",
  card: "#2a1648",
  line: "#33204f",
  line2: "#452c6d",
  red: "#9b55ff",        // primary brand accent (neon violet)
  redDeep: "#6c2bd9",
  neon: "#ff79c6",       // magenta accent lighting
  gold: "#ffc94a",
  mint: "#47d7ac",       // success
  danger: "#ff4d6d",
  muted: "#a99bb8",
  white: "#ffffff",
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 6, md: 10, lg: 14, xl: 20 } as const;

export const typography = {
  display: { fontFamily: "monospace", letterSpacing: 1.2 } as const,
  h1: { fontSize: 28, fontWeight: "800" as const, letterSpacing: 0.6 },
  h2: { fontSize: 20, fontWeight: "700" as const, letterSpacing: 0.4 },
  h3: { fontSize: 16, fontWeight: "700" as const },
  body: { fontSize: 14, fontWeight: "400" as const, lineHeight: 20 },
  small: { fontSize: 12, fontWeight: "400" as const, lineHeight: 17 },
  micro: { fontSize: 10, fontWeight: "600" as const, letterSpacing: 1.4 },
};

export const statusColor = (status: string): string => {
  const map: Record<string, string> = {
    live: colors.neon,
    registration_open: colors.mint,
    approved: colors.mint,
    verified: colors.mint,
    published: colors.mint,
    active: colors.mint,
    completed: colors.muted,
    submitted: colors.red,
    pending: colors.gold,
    waitlisted: colors.gold,
    open: colors.gold,
    investigating: colors.gold,
    disputed: colors.danger,
    rejected: colors.danger,
    suspended: colors.danger,
    cancelled: colors.muted,
    archived: colors.muted,
    draft: colors.muted,
  };
  return map[status] ?? colors.muted;
};

export const modeLabel = (mode: string, teamSize?: number): string => {
  const base = { solo: "Solo", duo: "Duo", squad: "Squad", custom: "Custom" }[mode] ?? mode;
  return teamSize && teamSize > 1 ? `${base} ×${teamSize}` : base;
};
