"use client";

import dynamic from "next/dynamic";

const MapApp = dynamic(() => import("@/components/MapApp"), {
  ssr: false,
  loading: () => (
    <div className="boot-screen">
      <div className="boot-card">
        <p className="boot-kicker">Street Atlas</p>
        <h1>Loading the map</h1>
        <p>Preparing street-level tiles and local pins.</p>
      </div>
    </div>
  ),
});

export default function MapLoader() {
  return <MapApp />;
}
