export type Bounds = [west: number, south: number, east: number, north: number];

/**
 * OpenFreeMap allows at most 3,000 tiles and 50 MB per download. 500 vector tiles stays well
 * inside both; the actual size is also checked while downloading.
 */
export const MAX_TILES = 500;
export const MAX_DOWNLOAD_BYTES = 50 * 1000 * 1000;
/** Deepest zoom the tile source provides. */
const SOURCE_MAX_ZOOM = 14;

const column = (lng: number, z: number) => Math.min(2 ** z - 1, Math.max(0, Math.floor(((lng + 180) / 360) * 2 ** z)));
const row = (lat: number, z: number) => {
  const r = (Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180;
  return Math.min(2 ** z - 1, Math.max(0, Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * 2 ** z)));
};

export function tileCount([west, south, east, north]: Bounds, minZoom: number, maxZoom: number): number {
  let total = 0;
  for (let z = minZoom; z <= maxZoom; z++) {
    total += (column(east, z) - column(west, z) + 1) * (row(south, z) - row(north, z) + 1);
  }
  return total;
}

/** The most detailed download of `bounds` that fits the limit, or null if the area is too big. */
export function planDownload(bounds: Bounds, currentZoom: number) {
  const minZoom = Math.max(0, Math.min(SOURCE_MAX_ZOOM, Math.floor(currentZoom)));
  for (let maxZoom = SOURCE_MAX_ZOOM; maxZoom >= minZoom; maxZoom--) {
    const tiles = tileCount(bounds, minZoom, maxZoom);
    if (tiles <= MAX_TILES) return { minZoom, maxZoom, tiles };
  }
  return null;
}
