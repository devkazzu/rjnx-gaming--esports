import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { eq } from "drizzle-orm";
import { teams } from "@/db/schema";
import { DashboardSections } from "@/components/dashboard-sections";
import { getSessionUser } from "@/lib/rbac";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Dashboard", robots: { index: false } };

const SECTIONS = ["matches", "tournaments", "teams", "achievements", "notifications", "support", "profile", "security"] as const;
type Section = (typeof SECTIONS)[number];

export default async function DashboardSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!(SECTIONS as readonly string[]).includes(section)) notFound();
  const user = await getSessionUser();
  if (!user || !user.profile) notFound();

  const myTeam = user.profile.teamId
    ? ((await db.select().from(teams).where(eq(teams.id, user.profile.teamId)).limit(1))[0] ?? null)
    : null;

  return (
    <DashboardSections
      section={section as Section}
      profile={user.profile}
      email={user.email}
      emailVerifiedAt={user.emailVerifiedAt ? new Date(user.emailVerifiedAt).toISOString() : null}
      roles={user.roles}
      team={myTeam ? { id: myTeam.id, name: myTeam.name, tag: myTeam.tag, logoUrl: myTeam.logoUrl, captainId: myTeam.captainId, description: myTeam.description, country: myTeam.country, region: myTeam.region, isPublic: myTeam.isPublic, gameId: myTeam.gameId } : null}
    />
  );
}
