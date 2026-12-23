import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type {config} from "./model.ts";
import {API_BASE_URL, MAP_CONFIG as MC, DEFAULTS} from "./constants.ts";

let tileLayer: L.TileLayer | null = null;

function buildTileUrl(configObj: config) {
  const params = new URLSearchParams();
  Object.entries(configObj).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
          params.set(key, String(value));
      }
  });

  return `${API_BASE_URL}/api/tiles/{z}/{x}/{y}.png?${params.toString()}`;
}

const DEFAULT_CONFIG: config = {
    coeffs: DEFAULTS.DEFAULT_COEFFICIENTS,
    n: DEFAULTS.DEFAULT_N,
    iterations: DEFAULTS.DEFAULT_ITERS,
}

function addCursorCoordinates(map: L.Map) {
  const label = L.DomUtil.create("div", "cursor-coordinates");
  const control = new L.Control({ position: "bottomleft" });
  control.onAdd = () => label;
  control.addTo(map);

  let coordinates = "";
  const render = () => {
    label.textContent = `Zoom: ${map.getZoom()}${coordinates}`;
  };
  render();
  map.on("zoomend", render);

  map.on("mousemove", (event) => {
    // At zoom 0 a tile has side 1 and tile 0/0 starts at -0.5, see get_zxy_complex_space_offset in the backend
    const tile = map.project(event.latlng, 0).divideBy(MC.TILE_SIZE);
    const digits = 3 + Math.ceil(map.getZoom() * Math.log10(2));  // more digits when zoomed in
    coordinates = `, Re: ${(tile.x - 0.5).toFixed(digits)}, Im: ${(tile.y - 0.5).toFixed(digits)}`;
    render();
  });
}

export function createMap(elementId: string) {
  const MyCRS = L.extend({}, L.CRS.Simple, {
    transformation: new L.Transformation(40, 0, -40, 0),
  });

  const map = L.map(elementId, {
    crs: MyCRS,
    minZoom: MC.MIN_ZOOM,
    maxZoom: MC.MAX_ZOOM,
    zoomSnap: MC.ZOOM_SNAP,
  }).setView([MC.STARTING_VIEW[0], MC.STARTING_VIEW[1]], MC.STARTING_ZOOM);

  tileLayer = L.tileLayer(buildTileUrl(DEFAULT_CONFIG), {
    tileSize: MC.TILE_SIZE,
    maxZoom: MC.MAX_ZOOM,
    attribution: "me",
  }).addTo(map);

  addCursorCoordinates(map);

  return map;
}

export function setParameters(configObj: config) {
  if (!tileLayer) {
    throw new Error("Tile layer not initialized. Call createMap() first.");
  }

  tileLayer.setUrl(buildTileUrl(configObj));
}