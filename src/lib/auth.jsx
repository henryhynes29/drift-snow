// Auth layer for DRIFT.
// Wraps Supabase Auth in a React context. If Supabase isn't configured yet,
// every method is a safe no-op and `isConfigured` is false, so the existing
// demo app keeps working untouched.
import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { supabase, supabaseEnabled } from "./supabase.js";

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(supabaseEnabled);
  const [profileFor, setProfileFor] = useState(null); // which user's profile lookup has finished
  // true after someone opens the "reset your password" email link — the app shows
  // the set-a-new-password screen until they save one.
  const [recovering, setRecovering] = useState(() =>
    typeof window !== "undefined" && /type=recovery/.test(window.location.hash));

  const loadProfile = useCallback(async (userId) => {
    if (!supabaseEnabled || !userId) { setProfile(null); setProfileFor(null); return; }
    const { data } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
    setProfile(data || null);
    setProfileFor(userId);
  }, []);

  useEffect(() => {
    if (!supabaseEnabled) { setLoading(false); return; }
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadProfile(data.session?.user?.id);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
      setSession(s);
      loadProfile(s?.user?.id);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  // --- actions (all no-op safely when not configured) ---
  const signUp = async ({ email, password, name, phone, role = "customer" }) => {
    if (!supabaseEnabled) return { error: notConfigured() };
    const res = await plain(supabase.auth.signUp({ email, password, options: { data: { name, phone, role } } }));
    // Email already has an account: Supabase either says so, or (with email
    // confirmation on) returns a stand-in user with no identities and sends nothing.
    const taken = /already registered|already exists/i.test(res.error?.message || "")
      || (!res.error && !res.data?.session && res.data?.user?.identities?.length === 0);
    return taken ? { ...res, taken: true, error: { message: "That email already has an account." } } : res;
  };
  const signIn = async ({ email, password }) => {
    if (!supabaseEnabled) return { error: notConfigured() };
    return plain(supabase.auth.signInWithPassword({ email, password }));
  };
  // passwordless phone OTP (uses Twilio behind Supabase once you enable phone auth)
  const sendPhoneOtp = async (phone) => {
    if (!supabaseEnabled) return { error: notConfigured() };
    return supabase.auth.signInWithOtp({ phone });
  };
  const verifyPhoneOtp = async (phone, token) => {
    if (!supabaseEnabled) return { error: notConfigured() };
    return supabase.auth.verifyOtp({ phone, token, type: "sms" });
  };
  // Passwordless email: a code by email (length is set in Supabase). Creates the
  // account if it's new. Used at checkout so customers don't need a password.
  const sendEmailCode = async ({ email, name, phone }) => {
    if (!supabaseEnabled) return { error: notConfigured() };
    // Code-only flow: NO emailRedirectTo, so Supabase emails a 6-digit {{ .Token }}
    // the user types in, instead of a magic link that lands on the homepage with
    // nothing to enter. (The email template in Supabase must use {{ .Token }}.)
    return plain(supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true,
      data: { name: name || "", phone: phone || "", role: "customer" } } }));
  };
  const verifyEmailCode = async (email, token) => {
    if (!supabaseEnabled) return { error: notConfigured() };
    return plain(supabase.auth.verifyOtp({ email, token, type: "email" }));
  };
  // New password account that still has to confirm its email: send that code again.
  const resendSignupCode = async (email) => {
    if (!supabaseEnabled) return { error: notConfigured() };
    return plain(supabase.auth.resend({ type: "signup", email }));
  };
  const signOut = async () => {
    if (!supabaseEnabled) return;
    await supabase.auth.signOut();
    setProfile(null);
  };
  const refreshProfile = () => loadProfile(session?.user?.id);
  // Forgot password: email a reset link that comes back to this site.
  const resetPassword = async (email) => {
    if (!supabaseEnabled) return { error: notConfigured() };
    return plain(supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/?reset=1` }));
  };
  const updatePassword = async (password) => {
    if (!supabaseEnabled) return { error: notConfigured() };
    const res = await plain(supabase.auth.updateUser({ password }));
    if (!res.error) {
      setRecovering(false);
      try { window.history.replaceState(null, "", window.location.pathname); } catch { /* ignore */ }
    }
    return res;
  };

  const value = {
    isConfigured: supabaseEnabled,
    loading,
    session,
    user: session?.user || null,
    profile,
    profileReady: !!session && profileFor === session.user.id,
    role: profile?.role || null,
    recovering: recovering && !!session,
    signUp, signIn, sendPhoneOtp, verifyPhoneOtp, sendEmailCode, verifyEmailCode, resendSignupCode, signOut, refreshProfile, resetPassword, updatePassword,
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

// No signal reads as "Failed to fetch" / "Load failed" otherwise.
async function plain(call) {
  const res = await call;
  return /failed to fetch|load failed|networkerror|network request failed/i.test(res?.error?.message || "")
    ? { ...res, error: { message: "Can't connect. Check your signal and try again." } } : res;
}

function notConfigured() {
  return { message: "Supabase isn't configured yet — add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY." };
}
