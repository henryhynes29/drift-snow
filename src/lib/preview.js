// Is this a test version (a branch on Vercel) instead of the live site?
// Test versions share the live database and card processing, so the app only shows
// test bookings here. The server has matching rules (PREVIEW in api/_lib.js).
export const PREVIEW = typeof __PREVIEW__ !== "undefined" && __PREVIEW__ === true;
export const PREVIEW_NOTE = "Test version. Real jobs are hidden, but cards here are real.";
// Jobs a driver may see on this version of the site.
export const visibleJobs = (rows) => (PREVIEW ? (rows || []).filter((r) => r.is_test) : rows || []);
