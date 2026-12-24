import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const url = process.env.NEXT_PUBLIC_APP_URL ?? "https://rjnxgamingesports.com";

export const metadata: Metadata = {
  metadataBase: new URL(url),
  title: {
    default: "RJNX GAMING ESPORTS — PLAY. COMPETE. CONQUER.",
    template: "%s | RJNX GAMING ESPORTS",
  },
  description:
    "RJNX GAMING ESPORTS runs verified competitive tournaments across BGMI, Free Fire MAX, Valorant, COD Mobile, CS2 and EA FC. Register free, get room credentials, submit results and climb the real leaderboard. BE SAVAGE. NOT AVERAGE.",
  keywords: [
    "RJNX GAMING ESPORTS",
    "esports tournaments",
    "BGMI tournament",
    "Free Fire tournament",
    "Valorant league",
    "COD Mobile esports",
    "gaming leaderboard",
    "online esports platform",
  ],
  authors: [{ name: "RJNX GAMING ESPORTS" }],
  openGraph: {
    type: "website",
    siteName: "RJNX GAMING ESPORTS",
    title: "RJNX GAMING ESPORTS — PLAY. COMPETE. CONQUER.",
    description: "Free-entry tournaments, verified results and real rankings. BE SAVAGE. NOT AVERAGE.",
    url,
    images: [{ url: "/og-cover.png", width: 1284, height: 2778, alt: "RJNX GAMING ESPORTS" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "RJNX GAMING ESPORTS",
    description: "PLAY. COMPETE. CONQUER. — BE SAVAGE. NOT AVERAGE.",
    images: ["/og-cover.png"],
  },
  robots: { index: true, follow: true },
  icons: { icon: "/favicon.svg", apple: "/icon-512.png" },
  alternates: { canonical: url },
};

export const viewport: Viewport = {
  themeColor: "#0a0714",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

async function MaintenanceBanner() {
  const [{ getMaintenanceMode }, { getSessionUser }] = await Promise.all([
    import("@/lib/maintenance"),
    import("@/lib/rbac"),
  ]);
  const mode = await getMaintenanceMode();
  const user = await getSessionUser();
  if (!mode.enabled || user?.isStaff) return null;
  return (
    <div className="border-b border-rjnx-gold/40 bg-rjnx-gold/10 px-4 py-2.5 text-center">
      <p className="font-display text-[11px] font-bold uppercase tracking-[0.18em] text-rjnx-gold">Maintenance mode</p>
      <p className="mt-0.5 text-xs text-rjnx-white/80">{mode.message}</p>
    </div>
  );
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Saira+Condensed:wght@500;600;700;800&family=Barlow:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-rjnx-void text-rjnx-white antialiased no-tap-highlight">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-rjnx-red focus:px-4 focus:py-2 focus:text-white"
        >
          Skip to content
        </a>
        <MaintenanceBanner />
        {children}
      </body>
    </html>
  );
}
