import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
import { ToastProvider } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reset password", robots: { index: false } };

export default function ResetPasswordPage() {
  return (
    <ToastProvider>
      <Suspense fallback={null}>
        <AuthForm mode="reset" />
      </Suspense>
    </ToastProvider>
  );
}
