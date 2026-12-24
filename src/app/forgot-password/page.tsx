import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { ToastProvider } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Forgot password", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <ToastProvider>
      <Suspense fallback={null}>
        <AuthForm mode="forgot" />
      </Suspense>
    </ToastProvider>
  );
}
