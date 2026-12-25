"use client";

/**
 * Authentication screens shared by /login, /register, /forgot-password,
 * /reset-password and /verify-email. Password strength is shown live; the
 * server enforces the same policy independently.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiClientError } from "@/lib/client-api";
import { Button, Card, Field, Input } from "./ui";
import { IconAlert, IconCheck, IconEye, IconEyeOff, IconLock, IconTrophy } from "./icons";
import { passwordStrength } from "@/lib/password-policy";

type Mode = "login" | "register" | "forgot" | "reset" | "verify";

export function AuthForm({ mode, demoCredentials }: { mode: Mode; demoCredentials?: { email: string; password: string; playerEmail: string; playerPassword: string } | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? "";
  const tokenParam = params.get("token") ?? "";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [country, setCountry] = useState("");
  const [inGameName, setInGameName] = useState("");
  const [gameUid, setGameUid] = useState("");
  const [token, setToken] = useState(tokenParam);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (tokenParam && (mode === "reset" || mode === "verify")) setToken(tokenParam);
  }, [tokenParam, mode]);

  const strength = useMemo(() => (password ? passwordStrength(password) : 0), [password]);
  const strengthLabel = strength >= 80 ? "Strong" : strength >= 50 ? "Fair" : strength > 0 ? "Weak" : "";
  const strengthTone = strength >= 80 ? "bg-rjnx-mint" : strength >= 50 ? "bg-rjnx-gold" : "bg-rjnx-red";

  const titles: Record<Mode, { title: string; subtitle: string; cta: string }> = {
    login: { title: "Sign in to the arena", subtitle: "Session persists for 7 days. Suspended accounts are blocked server side.", cta: "Sign in" },
    register: { title: "Create your competitor account", subtitle: "Free forever. You get a permanent RJNX player ID and a rating starting at 1000.", cta: "Create account" },
    forgot: { title: "Reset your password", subtitle: "We email a single-use link valid for 60 minutes.", cta: "Send reset link" },
    reset: { title: "Choose a new password", subtitle: "All sessions are signed out after the change.", cta: "Update password" },
    verify: { title: "Verify your email", subtitle: "Verification unlocks tournament registration.", cta: "Verify email" },
  };
  const copy = titles[mode];

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === "login") {
        const res = await api.post<{ isStaff?: boolean; roles?: Array<{ key: string }> }>("/auth/login", { email, password, platform: "web" });
        const isStaff = (res.roles ?? []).some((r) => r.key !== "player");
        router.push(next || (isStaff ? "/admin" : "/dashboard"));
        router.refresh();
        return;
      }
      if (mode === "register") {
        if (password !== confirmPassword) {
          setError("Passwords do not match");
          return;
        }
        await api.post("/auth/register", { email, password, username, displayName: displayName || undefined, country: country || undefined, inGameName: inGameName || undefined, gameUid: gameUid || undefined });
        setInfo("Account created. A verification email was queued — check Admin → Communication → Email outbox if no provider is configured.");
        router.push(next || "/dashboard");
        router.refresh();
        return;
      }
      if (mode === "forgot") {
        const res = await api.post<{ message: string }>("/auth/forgot-password", { email });
        setInfo(res.message);
        return;
      }
      if (mode === "reset") {
        if (password !== confirmPassword) {
          setError("Passwords do not match");
          return;
        }
        await api.post("/auth/reset-password", { token, password });
        setInfo("Password updated. You can sign in now.");
        setTimeout(() => router.push("/login"), 1200);
        return;
      }
      const res = await api.post<{ verified: boolean }>("/auth/verify-email", { token });
      setInfo(res.verified ? "Email verified — your account is fully unlocked." : "Already verified.");
    } catch (e) {
      setError(e instanceof ApiClientError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <Link href="/" className="inline-flex items-center gap-2">
            <span className="grid h-10 w-10 place-items-center rounded-md border border-rjnx-red/40 bg-rjnx-red/10 text-rjnx-red"><IconTrophy size={20} /></span>
            <span className="text-left leading-none">
              <span className="block font-display text-sm font-bold uppercase tracking-[0.22em] text-white">RJNX</span>
              <span className="block font-display text-[9px] uppercase tracking-[0.3em] text-rjnx-red">Gaming Esports</span>
            </span>
          </Link>
          <h1 className="mt-6 font-display text-2xl font-bold uppercase tracking-tight text-white">{copy.title}</h1>
          <p className="mt-2 text-sm text-rjnx-muted">{copy.subtitle}</p>
        </div>

        <Card className="p-6" glow>
          <form onSubmit={submit} className="space-y-4" noValidate>
            {mode === "register" ? (
              <>
                <Field label="Username" required hint="3–32 characters, letters, numbers, dot, dash, underscore">
                  <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required minLength={3} maxLength={32} placeholder="SavageKing" />
                </Field>
                <Field label="Display name">
                  <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={80} placeholder="Arjun Verma" />
                </Field>
              </>
            ) : null}

            {mode !== "verify" ? (
              <Field label="Email" required>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required placeholder="you@example.com" />
              </Field>
            ) : null}

            {mode === "register" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="In-game name"><Input value={inGameName} onChange={(e) => setInGameName(e.target.value)} maxLength={48} placeholder="IGN" /></Field>
                <Field label="Game UID"><Input value={gameUid} onChange={(e) => setGameUid(e.target.value)} maxLength={64} placeholder="5120098471" /></Field>
                <Field label="Country"><Input value={country} onChange={(e) => setCountry(e.target.value)} maxLength={64} placeholder="India" /></Field>
              </div>
            ) : null}

            {mode === "login" || mode === "register" || mode === "reset" ? (
              <Field label="Password" required hint={mode === "register" ? "10+ characters with upper, lower, number and symbol" : undefined}>
                <div className="relative">
                  <Input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    required
                    minLength={mode === "register" ? 10 : undefined}
                    className="pr-11"
                    placeholder="••••••••••"
                  />
                  <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-rjnx-muted hover:text-white" aria-label={showPassword ? "Hide password" : "Show password"}>
                    {showPassword ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                  </button>
                </div>
              </Field>
            ) : null}

            {mode === "register" || mode === "reset" ? (
              <>
                <div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div className={`h-full rounded-full ${strengthTone} transition-all duration-500`} style={{ width: `${strength}%` }} />
                  </div>
                  <p className="mt-1 text-[11px] text-rjnx-muted">{strengthLabel ? `Password strength: ${strengthLabel}` : "Strength updates as you type"}</p>
                </div>
                <Field label="Confirm password" required>
                  <Input type={showPassword ? "text" : "password"} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" required placeholder="••••••••••" invalid={Boolean(confirmPassword) && confirmPassword !== password} />
                </Field>
              </>
            ) : null}

            {mode === "reset" || mode === "verify" ? (
              <Field label="Token" required hint="Prefilled from the emailed link">
                <Input value={token} onChange={(e) => setToken(e.target.value)} required className="font-mono text-xs" placeholder="paste token" />
              </Field>
            ) : null}

            {error ? (
              <p className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
                <IconAlert size={14} className="mt-0.5 shrink-0" /> {error}
              </p>
            ) : null}
            {info ? (
              <p className="flex items-start gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
                <IconCheck size={14} className="mt-0.5 shrink-0" /> {info}
              </p>
            ) : null}

            <Button type="submit" fullWidth size="lg" loading={busy} icon={<IconLock size={15} />}>
              {copy.cta}
            </Button>
          </form>

          <div className="mt-5 space-y-2 border-t border-rjnx-line pt-4 text-center text-xs text-rjnx-muted">
            {mode === "login" ? (
              <>
                <p><Link href="/register" className="text-rjnx-red hover:underline">Create a free account</Link> · <Link href="/forgot-password" className="hover:underline">Forgot password?</Link></p>
                {demoCredentials?.email ? (
                  <div className="rounded-lg border border-rjnx-line bg-rjnx-black/50 p-3 text-left">
                    <p className="font-display text-[10px] font-bold uppercase tracking-[0.18em] text-rjnx-gold">Sandbox accounts</p>
                    <ul className="mt-2 space-y-1 font-mono text-[11px] text-rjnx-muted">
                      <li>Super admin: {demoCredentials.email} / {demoCredentials.password}</li>
                      <li>Player: {demoCredentials.playerEmail} / {demoCredentials.playerPassword}</li>
                    </ul>
                    <button
                      type="button"
                      className="mt-2 font-display text-[10px] uppercase tracking-[0.14em] text-rjnx-red hover:text-white"
                      onClick={() => { setEmail(demoCredentials.email); setPassword(demoCredentials.password); }}
                    >
                      Fill super admin credentials
                    </button>
                    <p className="mt-2 text-[10px] text-rjnx-muted/70">Development and opt-in preview builds only. Never shown in production.</p>
                  </div>
                ) : null}
              </>
            ) : null}
            {mode === "register" ? <p>Already competing? <Link href="/login" className="text-rjnx-red hover:underline">Sign in</Link></p> : null}
            {mode === "forgot" ? <p><Link href="/login" className="text-rjnx-red hover:underline">Back to sign in</Link></p> : null}
            {mode === "reset" ? <p><Link href="/login" className="text-rjnx-red hover:underline">Back to sign in</Link></p> : null}
            {mode === "verify" ? <p><Link href="/login" className="text-rjnx-red hover:underline">Continue to sign in</Link> · <Link href="/dashboard" className="hover:underline">Open dashboard</Link></p> : null}
            <p className="pt-1 font-display text-[10px] uppercase tracking-[0.24em] text-rjnx-red/70">Be savage. Not average.</p>
          </div>
        </Card>
      </div>
    </div>
  );
}
