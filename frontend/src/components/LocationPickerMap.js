"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const DEFAULT_CENTER = [13.08, 77.67];

export default function LocationPickerMap({ latitude, longitude, onSelect }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const pinRef = useRef(null);
  const onSelectRef = useRef(onSelect);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 11,
      scrollWheelZoom: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    map.on("click", (e) => {
      const { lat, lng } = e.latlng;
      onSelectRef.current?.(lat.toFixed(6), lng.toFixed(6));
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      pinRef.current = null;
    };
  }, []);

  // Move pin & smoothly pan whenever coordinates update
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const lat = Number.parseFloat(latitude);
    const lng = Number.parseFloat(longitude);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      if (pinRef.current) {
        pinRef.current.remove();
        pinRef.current = null;
      }
      return;
    }

    if (!pinRef.current) {
      pinRef.current = L.circleMarker([lat, lng], {
        radius: 10,
        fillColor: "#2563eb",
        color: "#ffffff",
        weight: 3,
        opacity: 1,
        fillOpacity: 1,
      }).addTo(map);
    } else {
      pinRef.current.setLatLng([lat, lng]);
    }

    const targetZoom = Math.max(map.getZoom(), 14);
    map.flyTo([lat, lng], targetZoom, { duration: 0.55 });
  }, [latitude, longitude]);

  return (
    <div className="relative isolate rounded-2xl overflow-hidden border border-slate-200 shadow-xs">
      <div ref={containerRef} className="w-full h-56 z-0 cursor-crosshair" />
      <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-[400] bg-white/95 backdrop-blur px-2.5 py-1 rounded-lg border border-slate-200 shadow-xs text-[11px] font-semibold text-slate-700">
        Tap anywhere on the map to drop the issue pin
      </div>
    </div>
  );
}