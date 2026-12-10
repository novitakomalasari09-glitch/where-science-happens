// One-off generator for the welcome hero's decorative dot-grid world map.
// Reads the bundled world-atlas topology (no network) and writes public/dot-world.svg.
// Run: node scripts/generate-dot-map.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { geoContains, geoEqualEarth } from "d3-geo";
import { feature } from "topojson-client";

const topology = JSON.parse(readFileSync(new URL("../src/data/countries-110m.json", import.meta.url), "utf8"));
const land = feature(topology, topology.objects.countries).features.filter((f) => f.id !== "010"); // no Antarctica

const W = 800;
const H = 360;
const STEP = 9; // px between dot centres
const projection = geoEqualEarth().scale(152).translate([W / 2, 200]);

let d = "";
let dots = 0;
for (let y = STEP / 2; y < H; y += STEP) {
  // Offset every other row for a hexagonal, less mechanical pattern.
  const row = Math.round(y / STEP);
  for (let x = (row % 2 ? STEP / 2 : 0) + STEP / 2; x < W; x += STEP) {
    const lonLat = projection.invert([x, y]);
    if (!lonLat || !Number.isFinite(lonLat[0]) || Math.abs(lonLat[0]) > 180) continue;
    if (land.some((f) => geoContains(f, lonLat))) {
      d += `M${+x.toFixed(1)} ${+y.toFixed(1)}h0`;
      dots += 1;
    }
  }
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" fill="none" aria-hidden="true"><path d="${d}" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/></svg>\n`;
writeFileSync(new URL("../public/dot-world.svg", import.meta.url), svg);
console.log(`dot-world.svg: ${dots} dots, ${(svg.length / 1024).toFixed(1)} KB`);
