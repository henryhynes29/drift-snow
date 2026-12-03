// ============================================================
// DRIFT theme — single source of truth for color, type, and depth.
// App.jsx, Landing.jsx and PropertyMap.jsx all import from here, so every
// screen switches together.
//
// Modes: "auto" (follows the phone's light/dark setting), "light", "dark".
// Light mode exists for a real reason: people check DRIFT outside, in bright
// sun off fresh snow, where a black screen with gray text washes out.
//
// How switching works: C / E / FD / FB are plain objects that components read
// at render time. applyTheme() rewrites their values in place, then notifies
// listeners (the app shell re-renders). No reload, no lost state.
// ============================================================

// NOTE: the brand accent uses the token names `amber*` throughout the app, but
// its VALUE is now pine green (natural, Northwoods). Keeping the token names
// avoids renaming hundreds of call sites; only the colors changed.

// DARK — slate night + pine (night variant of the birch theme)
const DARK = {
  night: "#111820",   // slate-blue night, warmer than pure black
  night2: "#18212C",  // inset panels, inputs
  slate: "#1C2733",   // cards
  slate2: "#243240",  // raised / selected cards
  line: "#30404F",    // hairlines
  lineSoft: "#22303C",
  ice: "#EDF1F2",     // primary text (warm white)
  mist: "#A2B0B0",    // secondary text
  mistDim: "#76858A", // tertiary text
  amber: "#4C9A72",   // brand — pine green
  amberDeep: "#367254",
  amberSoft: "#6FBE93",
  onAmber: "#06140D", // text on pine fills
  plow: "#5C86A8",    // muted steel-blue (plow blade)
  push: "#6FBE93",
  onPush: "#06140D",
  good: "#6FBE93",
  danger: "#D9644F",  // muted brick, not neon red
  violet: "#8FA6B0",  // de-neoned: slate instead of purple
  glass: "rgba(17,24,32,.8)",
  glassStrong: "rgba(24,33,44,.93)",
  scrim: "rgba(0,0,0,.58)",
  mapBg: "#17202A",
  mapGrid: "#263340",
};

// LIGHT — birch / paper + pine green (the default look)
const LIGHT = {
  night: "#F4F1EA",   // warm birch/paper background
  night2: "#FBFAF6",  // inset panels, inputs
  slate: "#FFFFFF",   // cards
  slate2: "#FFFFFF",
  line: "#E2DDD2",    // warm stone hairlines
  lineSoft: "#EBE7DD",
  ice: "#1F2A24",     // deep pine-charcoal text
  mist: "#5A6560",    // secondary text
  mistDim: "#8A938C", // tertiary text
  amber: "#2F6E57",   // brand — deep pine green (readable on paper)
  amberDeep: "#245542",
  amberSoft: "#3E8A6E",
  onAmber: "#FFFFFF",
  plow: "#5C7A92",    // slate-blue (plow blade)
  push: "#2F6E57",
  onPush: "#FFFFFF",
  good: "#2F6E57",
  danger: "#B5402C",  // warm brick
  violet: "#5C7A92",  // slate instead of purple
  glass: "rgba(244,241,234,.86)",
  glassStrong: "rgba(251,250,246,.94)",
  scrim: "rgba(31,42,36,.32)",
  mapBg: "#E8E4DA",
  mapGrid: "#D8D3C6",
};

const SHADOW_DARK = {
  low: "0 1px 2px rgba(0,0,0,.30)",
  mid: "0 6px 20px rgba(0,0,0,.28)",
  high: "0 18px 44px rgba(0,0,0,.42)",
  sheet: "0 -12px 40px rgba(0,0,0,.5)",
};
const SHADOW_LIGHT = {
  low: "0 1px 2px rgba(17,17,20,.06)",
  mid: "0 6px 20px rgba(17,17,20,.08)",
  high: "0 18px 44px rgba(17,17,20,.14)",
  sheet: "0 -12px 40px rgba(17,17,20,.14)",
};

// DRIFT type (shared with the landing page; fonts are bundled, see main.jsx):
//   FD — Big Shoulders Display: condensed Great-Lakes industrial display, for
//        headings and big numbers. FB — Instrument Sans for everything else.
//   FM — IBM Plex Mono for small labels/readouts.
export const FD = '"Big Shoulders Display", Impact, "Arial Narrow", sans-serif';
export const FB = '"Instrument Sans", -apple-system, system-ui, "Segoe UI", Roboto, sans-serif';
export const FM = '"IBM Plex Mono", ui-monospace, "SF Mono", Menlo, monospace';

const KEY = "drift-theme";

export function getThemeMode() {
  // Default to the birch-light theme for anyone who hasn't chosen. They can still
  // pick dark or auto in settings; this just sets the first-run look.
  try { return localStorage.getItem(KEY) || "light"; } catch (e) { return "light"; }
}
function systemLight() {
  try { return window.matchMedia("(prefers-color-scheme: light)").matches; } catch (e) { return false; }
}
export function resolveTheme(mode = getThemeMode()) {
  // Default (and "auto" without a system preference) is the birch-light theme.
  return mode === "auto" ? (systemLight() ? "light" : "dark") : mode;
}

const initial = resolveTheme();
export const C = { ...(initial === "light" ? LIGHT : DARK) };
export const E = { ...(initial === "light" ? SHADOW_LIGHT : SHADOW_DARK) };
export let isLight = initial === "light";

const listeners = new Set();
export function onThemeChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

function paintChrome() {
  if (typeof document === "undefined") return;
  document.body.style.background = C.night;
  document.documentElement.style.colorScheme = isLight ? "light" : "dark";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", C.night);
}

// Switch theme in place. `mode` = "auto" | "light" | "dark".
export function applyTheme(mode) {
  try { localStorage.setItem(KEY, mode); } catch (e) { /* private mode — still switches for this session */ }
  const resolved = resolveTheme(mode);
  isLight = resolved === "light";
  Object.assign(C, isLight ? LIGHT : DARK);
  Object.assign(E, isLight ? SHADOW_LIGHT : SHADOW_DARK);
  paintChrome();
  listeners.forEach((fn) => fn(resolved, mode));
}

// Follow the phone's setting live while in "auto".
if (typeof window !== "undefined" && window.matchMedia) {
  try {
    window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
      if (getThemeMode() === "auto") applyTheme("auto");
    });
  } catch (e) { /* older Safari — auto still resolves on next launch */ }
}
paintChrome();
