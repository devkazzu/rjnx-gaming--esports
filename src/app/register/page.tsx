import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { ToastProvider } from "@/components/ui";
import { getSessionUser } from "@/lib/rbac";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Create account", description: "Join RJNX GAMING ESPORTS free and start competing today." };

export default async function RegisterPage() {
  const user = await getSessionUser();
  if (user) redirect("/dashboard");
  return (
    <ToastProvider>
      <Suspense fallback={null}>
        <AuthForm mode="register" />
      </Suspense>
    </ToastProvider>
  );
}
