// Supabase client. Reads public keys from env; stays null (and the app runs
// in local demo mode) until VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY are set.
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseEnabled = Boolean(url && anon);
export const supabase = supabaseEnabled
  ? createClient(url, anon, {
      auth: {
        // Keep users signed in across visits (remember me): the session is
        // saved to localStorage and silently refreshed before it expires.
        persistSession: true,
        autoRefreshToken: true,
        storageKey: "drift.auth",
        storage: (() => {
          try {
            const t = "__drift_ls_test__";
            window.localStorage.setItem(t, "1");
            window.localStorage.removeItem(t);
            return window.localStorage;
          } catch {
            return undefined; // private mode / blocked storage → in-memory fallback
          }
        })(),
        detectSessionInUrl: true,
        // Implicit flow puts the session in the URL hash directly, so email
        // sign-in / password-reset links work even when the link opens in a
        // DIFFERENT browser than the one that requested it (the common real-world
        // case — Mail's in-app browser, Safari vs Chrome, etc.). PKCE needs a
        // code-verifier stored in the SAME browser, which silently fails and
        // dumps the user on the homepage.
        flowType: "implicit",
      },
    })
  : null;
