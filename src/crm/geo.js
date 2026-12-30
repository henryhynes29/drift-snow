// Where things are in Duluth, close enough for the sample. East of downtown the city is a tilted grid:
// avenues climb the hill from the lake, streets run along it. grid(43, 2) is 43rd Ave E, two streets up.
export const grid = (ave, st) => ({ lat: +(46.7866 + ave * 0.00094 + st * 0.00075).toFixed(5), lng: +(-92.0985 + ave * 0.00161 - st * 0.00094).toFixed(5) });
const toGrid = (p) => { const y = p.lat - 46.7866, x = p.lng + 92.0985, d = 0.00094 * -0.00094 - 0.00075 * 0.00161; return { ave: (y * -0.00094 - 0.00075 * x) / d, st: (0.00094 * x - y * 0.00161) / d }; };
const onGrid = (p) => { const g = toGrid(p); return g.ave > -2 && g.ave < 64 && g.st > -3 && g.st < 13; };
// A leg that turns at a corner instead of cutting across yards.
export function leg(a, b) {
  if (onGrid(a) && onGrid(b)) { const g = toGrid(a), h = toGrid(b); return [a, grid(h.ave, g.st), b]; }
  return [a, { lat: a.lat, lng: b.lng }, b];
}
export const legs = (pts) => pts.slice(1).flatMap((p, i) => leg(pts[i], p).slice(i ? 1 : 0));

const g = (a, s) => { const p = grid(a, s); return [p.lat, p.lng]; };
export const SHORE = [[46.70, -92.13], [46.755, -92.105], g(-6, -3.2), g(4, -3.2), g(14, -3), g(24, -3.4), g(36, -3.2), g(48, -3.4), g(62, -3.2), [46.89, -91.92]];
export const MAIN = [
  ["I-35", [[46.735, -92.20], [46.757, -92.142], [46.772, -92.115], g(0, -1.6), g(12, -1.6), g(26, -1.6)]], ["London Rd", [g(26, -1.6), g(45, -1.6), g(64, -1.6)]], ["Superior St", [g(-8, 0), g(20, 0), g(40, 0), g(62, 0)]],
  ["Woodland Ave", [g(19, 4), g(20, 11), [46.8262, -92.0800], [46.8440, -92.0810], [46.868, -92.086]]], ["Arrowhead Rd", [[46.8262, -92.0800], [46.8262, -92.1080], [46.8262, -92.1720], [46.8262, -92.232]]],
  ["Kenwood Ave", [g(9, 9), [46.8130, -92.1060], [46.8262, -92.1080], [46.856, -92.1085]]], ["Rice Lake Rd", [[46.8060, -92.1160], [46.8262, -92.1330], [46.868, -92.141]]],
  ["Miller Trunk Hwy", [[46.7920, -92.1290], [46.8060, -92.1530], [46.8180, -92.1720], [46.842, -92.232]]], ["Piedmont Ave", [[46.7700, -92.1230], [46.7800, -92.1340], [46.7780, -92.1560]]], ["Haines Rd", [[46.750, -92.1710], [46.8262, -92.1710], [46.8262, -92.1720]]],
  ["Maple Grove Rd", [[46.8010, -92.1500], [46.8010, -92.232]]], ["Stebner Rd", [[46.770, -92.1920], [46.8262, -92.1920]]], ["Glenwood St", [g(40, 12), g(60, 9)]],
];
export const SMALL = [
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((s) => [g(s < 5 ? -4 : 2, s), g(s < 7 ? 60 : 26, s)]), ...[9, 10].map((s) => [g(38, s), g(58, s)]), ...Array.from({ length: 32 }, (_, i) => i * 2).map((a) => [g(a, -1.6), g(a, a > 34 ? 10 : 8)]),
  ...[46.8300, 46.8345, 46.8390, 46.8485].map((y) => [[y, -92.1085], [y, -92.0600]]), ...[-92.0960, -92.0890, -92.0720, -92.0660].map((x) => [[46.8262, x], [46.8530, x]]),
  ...[46.7750, 46.7830, 46.8130].map((y) => [[y, -92.2200], [y, -92.1400]]), ...[-92.2100, -92.1810, -92.1610, -92.1480].map((x) => [[46.7700, x], [46.8262, x]]),
];
export const AREAS = [["Woodland", 46.8560, -92.0790], ["Hunters Park", 46.8415, -92.0690], ["Lakeside", ...g(48, 11.5)], ["Congdon", ...g(31, 10)], ["Kenwood", 46.8330, -92.1180], ["Hermantown", 46.8215, -92.2050], ["Piedmont Heights", 46.7690, -92.1500], ["Downtown", ...g(1, 3.5)]];
