/** Inline SVG icon set — no icon dependency, no runtime requests, fully themeable. */
import type { ReactElement, SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };
export type IconComponent = (p: IconProps) => ReactElement;

function base({ size = 18, ...props }: IconProps) {
  return {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    ...props,
  };
}

export const IconTrophy: IconComponent = (p) => (
  <svg {...base(p)}><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z" /><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3" /></svg>
);
export const IconSword: IconComponent = (p) => (
  <svg {...base(p)}><path d="M14.5 17.5 3 6V3h3l11.5 11.5" /><path d="m13 19 6-6" /><path d="m16 16 4 4" /><path d="M19 21l2-2" /></svg>
);
export const IconShield: IconComponent = (p) => (
  <svg {...base(p)}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /></svg>
);
export const IconTarget: IconComponent = (p) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.4" /></svg>
);
export const IconCrosshair = IconTarget;
export const IconFlame: IconComponent = (p) => (
  <svg {...base(p)}><path d="M12 22c4 0 7-2.7 7-6.5 0-4.5-4-6-4-9.5 0 0-3 1.5-3 5 0 1.5-1 2-1.7 1.3C9.4 11.4 9 10 9 8.5 7 10.3 5 12.6 5 15.5 5 19.3 8 22 12 22Z" /></svg>
);
export const IconBolt: IconComponent = (p) => (
  <svg {...base(p)}><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></svg>
);
export const IconCrown: IconComponent = (p) => (
  <svg {...base(p)}><path d="M3 7l4 4 5-7 5 7 4-4-2 12H5L3 7Z" /><path d="M5 21h14" /></svg>
);
export const IconUsers: IconComponent = (p) => (
  <svg {...base(p)}><path d="M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="3.2" /><path d="M22 20v-2a4 4 0 0 0-3-3.8M16.5 4.2A3.2 3.2 0 0 1 16.5 10" /></svg>
);
export const IconUser: IconComponent = (p) => (
  <svg {...base(p)}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6" /></svg>
);
export const IconHome: IconComponent = (p) => (
  <svg {...base(p)}><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1V10Z" /></svg>
);
export const IconCalendar: IconComponent = (p) => (
  <svg {...base(p)}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18" /></svg>
);
export const IconBell: IconComponent = (p) => (
  <svg {...base(p)}><path d="M18 8a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7" /><path d="M10.3 20a2 2 0 0 0 3.4 0" /></svg>
);
export const IconSearch: IconComponent = (p) => (
  <svg {...base(p)}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.2-3.2" /></svg>
);
export const IconSettings: IconComponent = (p) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 7.9 19l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3 13.6H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 5 7.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7 1.1V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1.3Z" /></svg>
);
export const IconChart: IconComponent = (p) => (
  <svg {...base(p)}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
);
export const IconLock: IconComponent = (p) => (
  <svg {...base(p)}><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
);
export const IconLogout: IconComponent = (p) => (
  <svg {...base(p)}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5M21 12H9" /></svg>
);
export const IconCheck: IconComponent = (p) => (
  <svg {...base(p)}><path d="m4 12 5 5L20 6" /></svg>
);
export const IconX: IconComponent = (p) => (
  <svg {...base(p)}><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const IconChevronRight: IconComponent = (p) => (
  <svg {...base(p)}><path d="m9 5 7 7-7 7" /></svg>
);
export const IconChevronDown: IconComponent = (p) => (
  <svg {...base(p)}><path d="m5 9 7 7 7-7" /></svg>
);
export const IconPlus: IconComponent = (p) => (
  <svg {...base(p)}><path d="M12 5v14M5 12h14" /></svg>
);
export const IconRefresh: IconComponent = (p) => (
  <svg {...base(p)}><path d="M21 12a9 9 0 1 1-2.6-6.4" /><path d="M21 4v5h-5" /></svg>
);
export const IconAlert: IconComponent = (p) => (
  <svg {...base(p)}><path d="M12 3 2 20h20L12 3Z" /><path d="M12 9v5M12 17.5v.5" /></svg>
);
export const IconInfo: IconComponent = (p) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.5" /></svg>
);
export const IconGamepad: IconComponent = (p) => (
  <svg {...base(p)}><path d="M6 12h4M8 10v4M15 11h.01M18 13h.01" /><rect x="2" y="6" width="20" height="12" rx="4" /></svg>
);
export const IconMenu: IconComponent = (p) => (
  <svg {...base(p)}><path d="M3 6h18M3 12h18M3 18h18" /></svg>
);
export const IconEye: IconComponent = (p) => (
  <svg {...base(p)}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></svg>
);
export const IconEyeOff: IconComponent = (p) => (
  <svg {...base(p)}><path d="M3 3l18 18M10.6 10.7a3 3 0 0 0 4 4.2" /><path d="M9.4 5.3A9.9 9.9 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.3 4.1M6.2 6.7A16.7 16.7 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 4-.85" /></svg>
);
export const IconUpload: IconComponent = (p) => (
  <svg {...base(p)}><path d="M12 16V4M8 8l4-4 4 4" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
);
export const IconDownload: IconComponent = (p) => (
  <svg {...base(p)}><path d="M12 4v12M8 12l4 4 4-4" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
);
export const IconClipboard: IconComponent = (p) => (
  <svg {...base(p)}><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1M9 10h6M9 14h4" /></svg>
);
export const IconAndroid: IconComponent = (p) => (
  <svg {...base(p)}><path d="M6 10h12v7a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-7Z" /><path d="M9 19v2M15 19v2" /><path d="M8.5 6.5 7.2 4.4M15.5 6.5l1.3-2.1" /><path d="M6 10a6 6 0 0 1 12 0" /><path d="M9.5 8h.01M14.5 8h.01" /></svg>
);
export const IconGlobe: IconComponent = (p) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3Z" /></svg>
);

export const ACHIEVEMENT_ICONS: Record<string, IconComponent> = {
  trophy: IconTrophy,
  sword: IconSword,
  shield: IconShield,
  target: IconTarget,
  crosshair: IconCrosshair,
  flame: IconFlame,
  bolt: IconBolt,
  crown: IconCrown,
  users: IconUsers,
};

export const IconLifebuoy: IconComponent = (p) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="3.6" />
    <path d="m5.6 5.6 3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9" />
  </svg>
);
export const IconWallet: IconComponent = (p) => (
  <svg {...base(p)}>
    <path d="M3 7a2 2 0 0 1 2-2h12v4" />
    <rect x="3" y="7" width="18" height="12" rx="2" />
    <path d="M16 13h2" />
  </svg>
);
export const IconClock: IconComponent = (p) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);
export const IconActivity: IconComponent = (p) => (
  <svg {...base(p)}>
    <path d="M3 12h4l2.5-7 4 14L16 12h5" />
  </svg>
);
