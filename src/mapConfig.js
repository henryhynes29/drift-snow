// Light-weight Mapbox settings shared by the app and landing page — no mapbox-gl
// import here, so pages that only need these don't download the 1.6 MB map library.
import { C } from "./theme.js";

export const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN || "";
export const MAP_ENABLED = !!MAPBOX_TOKEN;
const TOKEN = MAPBOX_TOKEN;
const HAZARD_FILL = "#FF453A";
export const SHOVEL_COLOR = "#7C4DFF";   // areas to shovel (sidewalks, patio, porch)

// ---- Static Images URL of an outline (thumbnails + driver view) ----
export function staticMapUrl(features, center, w = 400, h = 300) {
  if (!TOKEN) return null;
  const base = "https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static";
  if (features && features.length) {
    const styled = {
      type: "FeatureCollection",
      features: features.map((f) => {
        if (f.geometry?.type === "Point") {
          return { type: "Feature", geometry: f.geometry, properties: { "marker-color": HAZARD_FILL, "marker-symbol": "danger", "marker-size": "small" } };
        }
        if (f.properties?.mode === "hazard") {
          return { type: "Feature", geometry: f.geometry, properties: f.geometry?.type === "LineString"
            ? { stroke: HAZARD_FILL, "stroke-width": 4 }
            : { fill: HAZARD_FILL, "fill-opacity": 0.3, stroke: HAZARD_FILL, "stroke-width": 2 } };
        }
        const color = f.properties?.mode === "push" ? C.push : f.properties?.mode === "shovel" ? SHOVEL_COLOR : C.plow;
        return { type: "Feature", geometry: f.geometry, properties: { fill: color, "fill-opacity": 0.35, stroke: color, "stroke-width": 2 } };
      }),
    };
    const overlay = "geojson(" + encodeURIComponent(JSON.stringify(styled)) + ")";
    return `${base}/${overlay}/auto/${w}x${h}@2x?padding=30&access_token=${TOKEN}`;
  }
  if (center) return `${base}/${center.lng},${center.lat},17,0/${w}x${h}@2x?access_token=${TOKEN}`;
  return null;
}


// Two pictures of a property: one for the plow, one for the shoveling (null if none is mapped).
export const plowMapUrl = (features, center) => {
  const list = (features || []).filter((f) => f.geometry && f.properties?.mode !== "shovel");
  // Picked a size instead of outlining: a close-up with a pin on the house.
  if (!list.some((f) => f.properties?.mode === "plow") && sizeOnly({ features }) && center) {
    const at = `${center.lng},${center.lat}`;
    return TOKEN ? `https://api.mapbox.com/styles/v1/mapbox/satellite-streets-v12/static/pin-l+ffb020(${at})/${at},18.6,0/400x300@2x?access_token=${TOKEN}` : null;
  }
  return staticMapUrl(list, center);
};

// Customers who can't draw can pick a driveway size instead. It's stored in the
// property's features as an entry with no shape: { mode: "size", size: "2-car", sqft }.
export const sizeFeature = (s) => ({ type: "Feature", geometry: null, properties: { mode: "size", size: s.label, sqft: s.sqft, hazardsChecked: true } });
export const sizePicked = (p) => (p?.features || []).find((f) => f.properties?.mode === "size")?.properties || null;
// The size they picked, when there's no driveway outline to follow. Otherwise null.
export const sizeOnly = (p) => ((p?.features || []).some((f) => f.geometry && f.properties?.mode === "plow") ? null : sizePicked(p)?.size || null);
export const shovelMapUrl = (features, center) => {
  const list = (features || []).filter((f) => f.properties?.mode === "shovel" || f.properties?.mode === "hazard");
  return list.some((f) => f.properties?.mode === "shovel") ? staticMapUrl(list, center) : null;
};

// A property's hazards have been marked (or confirmed none) — stored on its plow outlines.
export const hazardsChecked = (p) => !!p && (!!p.hazardsChecked || (p.features || []).some((f) => f.properties?.hazardsChecked));

// Plain list of what the customer marked, for drivers: ["Curb / edge", "Well cap", ...]
export const hazardLabels = (p) => (p?.features || [])
  .filter((f) => f.properties?.mode === "hazard" || (f.geometry?.type === "Point" && f.properties?.mode !== "push"))
  .map((f) => f.properties?.label || "Hazard");
