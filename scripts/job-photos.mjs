// Real before/after job photos for the town and service pages.
//
// 1. Get the customer's OK. Crop out house numbers, license plates and faces.
// 2. Save both photos (about 800 x 600, .jpg or .webp, under 200 KB) in public/jobs/
// 3. Add a line below, then run: node scripts/seo-pages.mjs
//
//   { page: "snow-plowing-hermantown-mn", before: "hermantown-1-before.jpg", after: "hermantown-1-after.jpg",
//     what: "2-car driveway", where: "Hermantown", note: "8 inches of snow, cleared for $XX total." },
//
// Real jobs only. The section stays hidden on any page with nothing listed.
export const JOB_PHOTOS = [
];
