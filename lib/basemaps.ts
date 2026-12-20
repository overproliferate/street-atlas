import type { StyleSpecification } from "maplibre-gl";
import type { BasemapId } from "./types";

export const BASEMAPS: {
  id: BasemapId;
  label: string;
  hint: string;
}[] = [
  { id: "street", label: "3D Street", hint: "OpenFreeMap Liberty" },
  { id: "satellite", label: "Satellite", hint: "Esri World Imagery" },
  { id: "dark", label: "Dark", hint: "OpenFreeMap Dark" },
  { id: "topo", label: "Topo / Light", hint: "Carto Voyager" },
];

export function streetStyleUrl(): string {
  return "https://tiles.openfreemap.org/styles/liberty";
}

export function darkStyleUrl(): string {
  return "https://tiles.openfreemap.org/styles/dark";
}

export function topoStyleUrl(): string {
  return "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json";
}

export function satelliteStyle(showLabels: boolean): StyleSpecification {
  return {
    version: 8,
    sources: {
      imagery: {
        type: "raster",
        tiles: [
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution:
          "Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
      },
      roads: {
        type: "raster",
        tiles: [
          "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: "Roads © Esri",
      },
      places: {
        type: "raster",
        tiles: [
          "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: "Labels © Esri",
      },
    },
    layers: [
      {
        id: "imagery",
        type: "raster",
        source: "imagery",
      },
      {
        id: "satellite-roads",
        type: "raster",
        source: "roads",
        layout: { visibility: showLabels ? "visible" : "none" },
        paint: { "raster-opacity": 0.9 },
      },
      {
        id: "satellite-places",
        type: "raster",
        source: "places",
        layout: { visibility: showLabels ? "visible" : "none" },
      },
    ],
  };
}

export function styleForBasemap(
  id: BasemapId,
  satelliteLabels: boolean,
): string | StyleSpecification {
  if (id === "street") return streetStyleUrl();
  if (id === "dark") return darkStyleUrl();
  if (id === "topo") return topoStyleUrl();
  return satelliteStyle(satelliteLabels);
}

export function buildingPaint(basemap: BasemapId): {
  color: string;
  opacity: number;
} {
  if (basemap === "dark") return { color: "#6d7c8f", opacity: 0.88 };
  if (basemap === "satellite") return { color: "#d9c7a3", opacity: 0.55 };
  if (basemap === "topo") return { color: "#c4b49a", opacity: 0.78 };
  return { color: "#c9bba6", opacity: 0.8 };
}
