import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { ToastProvider } from "@/components/ui";
import { getSessionUser } from "@/lib/rbac";
import { getPublicSetting } from "@/lib/server-data";
import { config } from "@/lib/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user && user.status !== "suspended") redirect(user.isStaff ? "/admin" : "/dashboard");
  // The runtime config is authoritative: a stale `demo_mode` row in the database
  // must never reveal credentials on a production deployment.
  const demo = config.seed.demoMode ? await getPublicSetting<{ enabled: boolean }>("demo_mode") : null;
  const demoCredentials = demo?.enabled
    ? {
        email: config.seed.adminEmail,
        password: config.seed.adminPassword,
        playerEmail: config.seed.demoPlayerEmail,
        playerPassword: config.seed.demoPlayerPassword,
      }
    : null;

  return (
    <ToastProvider>
      <Suspense fallback={null}>
        <AuthForm mode="login" demoCredentials={demoCredentials} />
      </Suspense>
    </ToastProvider>
  );
}
