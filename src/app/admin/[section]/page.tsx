import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminSections } from "@/components/admin-sections";
import { getSessionUser } from "@/lib/rbac";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin", robots: { index: false } };

const SECTIONS = [
  "tournaments", "registrations", "matches", "results", "players", "teams",
  "disputes", "reports", "content", "announcements", "staff", "settings", "audit", "outbox",
  "support", "finance", "sessions", "security", "analytics", "health", "brackets", "leaderboard",
] as const;
type Section = (typeof SECTIONS)[number];

export default async function AdminSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!(SECTIONS as readonly string[]).includes(section)) notFound();
  const user = await getSessionUser();
  if (!user || !user.isStaff) notFound();

  return <AdminSections section={section as Section} permissions={user.permissions} roles={user.roles} userId={user.id} email={user.email} />;
}
