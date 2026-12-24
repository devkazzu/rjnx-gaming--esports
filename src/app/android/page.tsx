import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteNav } from "@/components/site-shell";
import { Badge, Card, LinkButton, SectionHeading } from "@/components/ui";
import { IconAndroid, IconBell, IconBolt, IconLock, IconRefresh, IconShield } from "@/components/icons";
import { getChrome, getPublicSetting } from "@/lib/server-data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Android application",
  description: "The native RJNX GAMING ESPORTS Android app: React Native + Expo, secure sessions, push notifications and deep links.",
};

const SCREENS = [
  { name: "Home", body: "Personalised welcome, profile summary, featured tournaments, upcoming matches, live status, announcements, news, leaderboard preview and quick actions." },
  { name: "Tournaments", body: "Filterable event list, full details, rules, prize split, registration and cancellation with waitlist support." },
  { name: "My Matches", body: "Upcoming, ongoing and completed fixtures with countdown, private room reveal, check-in, result submission with photo evidence and disputes." },
  { name: "Teams", body: "Create a team, invite players, accept or reject invitations, manage the roster and inspect team statistics." },
  { name: "Leaderboard", body: "Global, weekly, monthly and per-game rankings for players and teams, computed from published results." },
  { name: "Profile", body: "Player ID, IGN, game UID, favourite title, country, team, record, win rate, tournament history, achievements and editable fields." },
];

const FEATURES = [
  { icon: <IconShield size={16} />, title: "Secure sessions", body: "Tokens live in Expo SecureStore, are sent as bearer tokens and expire server side. Logout revokes the session row." },
  { icon: <IconBell size={16} />, title: "Push notifications", body: "Expo push for room releases, match reminders, result updates, team invites and announcements." },
  { icon: <IconBolt size={16} />, title: "Deep linking", body: "rjnxesports://tournament/<slug>, /match/<id>, /team/<id> open the matching screen; verified Android App Links supported." },
  { icon: <IconRefresh size={16} />, title: "Offline & loading states", body: "Skeleton loaders, pull-to-refresh, cached last response and explicit empty/error states on every screen." },
  { icon: <IconLock size={16} />, title: "Private by design", body: "Room credentials and evidence are fetched per request from authorised endpoints and are never cached to disk." },
  { icon: <IconAndroid size={16} />, title: "Native feel", body: "Material bottom navigation, hardware back button handling, splash screen, adaptive icon and haptic feedback." },
];

export default async function AndroidPage() {
  const chrome = await getChrome();
  const android = await getPublicSetting<{ packageName: string; scheme: string; latestVersion: string; playStoreUrl: string | null }>("android");

  return (
    <div className="min-h-screen">
      <SiteNav me={chrome.me} unread={chrome.unread} />
      <main id="main" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <SectionHeading
          eyebrow="Native Android"
          title="RJNX GAMING ESPORTS mobile"
          subtitle="A real native application — React Native with Expo, TypeScript, native navigation and the same hardened PostgreSQL backend as the website. Not a WebView wrapper."
        />

        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div className="space-y-6">
            <Card className="p-6" glow>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="border-rjnx-mint/40 bg-rjnx-mint/10 text-rjnx-mint">React Native + Expo</Badge>
                <Badge>TypeScript</Badge>
                <Badge>Expo Router</Badge>
                <Badge>expo-notifications</Badge>
                <Badge>expo-secure-store</Badge>
              </div>
              <dl className="mt-6 grid gap-4 sm:grid-cols-2">
                <div><dt className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Application name</dt><dd className="mt-1 font-display text-sm font-bold text-white">RJNX GAMING ESPORTS</dd></div>
                <div><dt className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Package name</dt><dd className="mt-1 font-mono text-sm text-rjnx-neon">{android?.packageName ?? "com.rjnxgamingesports.app"}</dd></div>
                <div><dt className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Deep link scheme</dt><dd className="mt-1 font-mono text-sm text-rjnx-neon">{android?.scheme ?? "rjnxesports"}://</dd></div>
                <div><dt className="text-[10px] uppercase tracking-[0.16em] text-rjnx-muted">Version</dt><dd className="mt-1 font-display text-sm font-bold text-white">{android?.latestVersion ?? "1.0.0"}</dd></div>
              </dl>
              <div className="mt-6 flex flex-wrap gap-3">
                <LinkButton href="/android/build" variant="primary">Build &amp; release guide</LinkButton>
                <LinkButton href="/api/docs" variant="outline">Mobile API surface</LinkButton>
                {android?.playStoreUrl ? <LinkButton href={android.playStoreUrl}>Play Store</LinkButton> : null}
              </div>
              <p className="mt-4 text-[11px] leading-relaxed text-rjnx-muted">
                Source lives in <code className="font-mono text-rjnx-white/80">/mobile</code> in this repository. Release artifacts (APK + AAB) are produced with
                <code className="font-mono text-rjnx-white/80"> eas build -p android</code> or a local Gradle build, signed with your own upload key.
              </p>
            </Card>

            <div>
              <h2 className="mb-3 font-display text-sm font-bold uppercase tracking-[0.16em] text-white">Main navigation</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {SCREENS.map((s, i) => (
                  <Card key={s.name} className="p-4">
                    <p className="font-display text-xs font-bold uppercase tracking-[0.16em] text-rjnx-red">Tab {i + 1} · {s.name}</p>
                    <p className="mt-2 text-xs leading-relaxed text-rjnx-muted">{s.body}</p>
                  </Card>
                ))}
              </div>
            </div>
          </div>

          <aside className="space-y-4">
            {FEATURES.map((f) => (
              <Card key={f.title} className="p-5">
                <p className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide text-white">
                  <span className="text-rjnx-red">{f.icon}</span>{f.title}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-rjnx-muted">{f.body}</p>
              </Card>
            ))}
            <Card className="p-5">
              <h3 className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-rjnx-red">Consistent branding</h3>
              <p className="mt-2 text-xs leading-relaxed text-rjnx-muted">
                The mobile app shares the web design tokens: void/charcoal surfaces, RJNX red and white accents, sparing neon highlights, display typography and the
                clipped-corner card language. One design system, two platforms.
              </p>
              <Link href="/" className="mt-3 inline-block font-display text-xs uppercase tracking-[0.14em] text-rjnx-red hover:text-white">See the web platform</Link>
            </Card>
          </aside>
        </div>
      </main>
      <SiteFooter socials={chrome.socials} />
    </div>
  );
}
