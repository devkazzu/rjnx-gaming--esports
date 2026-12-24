import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { ToastProvider } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Verify email", robots: { index: false } };

export default function VerifyEmailPage() {
  return (
    <ToastProvider>
      <Suspense fallback={null}>
        <AuthForm mode="verify" />
      </Suspense>
    </ToastProvider>
  );
}
