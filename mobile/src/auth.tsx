/**
 * Authentication context: session persistence, login, registration, logout and
 * suspension handling. Roles/permissions always come from the server.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, ApiError, getToken, setToken } from "./api";

export type Profile = {
  playerId: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  inGameName: string | null;
  gameUid: string | null;
  favoriteGameId: string | null;
  teamId: string | null;
  country: string | null;
  region: string | null;
  bio: string | null;
  matchesPlayed: number;
  wins: number;
  losses: number;
  kills: number;
  points: number;
  rating: number;
  currentStreak: number;
  bestStreak: number;
  tournamentsPlayed: number;
  tournamentsWon: number;
  rankTier: string;
  globalRank: number | null;
  achievementPoints: number;
  referralCode: string | null;
  rewardPoints: number;
};

export type SessionUser = {
  id: string;
  email: string;
  status: string;
  emailVerifiedAt: string | null;
  roles: string[];
  permissions: string[];
  isStaff: boolean;
  profile: Profile | null;
};

type AuthValue = {
  user: SessionUser | null;
  loading: boolean;
  error: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (payload: Record<string, unknown>) => Promise<void>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  requestReset: (email: string) => Promise<string>;
  resetPassword: (token: string, password: string) => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const me = await api.get<SessionUser>("/auth/me");
      setUser(me);
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setUser(null);
        await setToken(null);
        setError(e.message);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const token = await getToken();
      if (!token) {
        if (active) setLoading(false);
        return;
      }
      try {
        const me = await api.get<SessionUser>("/auth/me");
        if (active) setUser(me);
      } catch {
        if (active) await setToken(null);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const res = await api.post<{ accessToken?: string }>("/auth/login", { email, password, platform: "android" });
    if (res.accessToken) await setToken(res.accessToken);
    await refresh();
  }, [refresh]);

  const signUp = useCallback(async (payload: Record<string, unknown>) => {
    await api.post("/auth/register", payload);
    const res = await api.post<{ accessToken?: string }>("/auth/login", {
      email: String(payload.email),
      password: String(payload.password),
      platform: "android",
    });
    if (res.accessToken) await setToken(res.accessToken);
    await refresh();
  }, [refresh]);

  const signOut = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      /* best effort — the local token is always cleared */
    }
    await setToken(null);
    setUser(null);
  }, []);

  const requestReset = useCallback(async (email: string) => {
    const res = await api.post<{ message: string }>("/auth/forgot-password", { email });
    return res.message;
  }, []);

  const resetPassword = useCallback(async (token: string, password: string) => {
    await api.post("/auth/reset-password", { token, password });
  }, []);

  const value = useMemo<AuthValue>(
    () => ({ user, loading, error, signIn, signUp, signOut, refresh, requestReset, resetPassword }),
    [user, loading, error, signIn, signUp, signOut, refresh, requestReset, resetPassword],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
