"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { RefreshCw, X } from "lucide-react";
import { fetchComplaints } from "@/lib/api";

const STATUS_COLORS = {
  Submitted: "#f59e0b",     // Amber
  Seen: "#38bdf8",          // Sky
  "In Progress": "#a855f7", // Purple
  Resolved: "#10b981",      // Emerald
};

const PILOT_VIEWS = [
  { label: "All Bengaluru", coords: [13.12, 77.68], zoom: 11 },
  { label: "Chikka Banaswadi", coords: [13.011, 77.6518], zoom: 14 },
  { label: "Devanahalli", coords: [13.2473, 77.7112], zoom: 14 },
];

export default function IssueMap({
  refreshKey,
  wards = [],
  categories = ["Roads", "Water", "Waste", "Lights", "Drainage"],
  onTrack,
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const onTrackRef = useRef(onTrack);

  useEffect(() => {
    onTrackRef.current = onTrack;
  }, [onTrack]);

  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [wardId, setWardId] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");

  // 1. Initialize Leaflet + OpenStreetMap once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [13.12, 77.68],
      zoom: 11,
      scrollWheelZoom: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // 2. Fetch filtered complaints
  async function loadComplaints() {
    setLoading(true);
    setError("");
    try {
      const data = await fetchComplaints({ ward_id: wardId, category, status });
      setComplaints(data.complaints || []);
    } catch {
      setError("Could not load map pins. Make sure Express is running on port 5000.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadComplaints();
  }, [wardId, category, status, refreshKey]);

  // 3. Plot markers with safe DOM popups + direct Track/RTI button
  useEffect(() => {
    const layer = markersLayerRef.current;
    const map = mapInstanceRef.current;
    if (!layer || !map) return;

    layer.clearLayers();
    const bounds = [];

    complaints.forEach((item) => {
      const lat = Number(item.latitude);
      const lng = Number(item.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      const color = STATUS_COLORS[item.status] || "#3b82f6";
      bounds.push([lat, lng]);

      const marker = L.circleMarker([lat, lng], {
        radius: 9,
        fillColor: color,
        color: "#0f172a",
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9,
      });

      // Build popup with DOM nodes (XSS-safe + direct React callback)
      const root = document.createElement("div");
      root.style.width = "225px";
      root.style.fontFamily = "system-ui, sans-serif";
      root.style.color = "#0f172a";

      const img = document.createElement("img");
      img.src = item.image_url;
      img.alt = item.category;
      img.style.width = "100%";
      img.style.height = "110px";
      img.style.objectFit = "cover";
      img.style.borderRadius = "6px";
      img.style.marginBottom = "6px";
      root.appendChild(img);

      const header = document.createElement("div");
      header.style.display = "flex";
      header.style.justifyContent = "space-between";
      header.style.alignItems = "center";
      header.style.fontSize = "11px";
      header.style.marginBottom = "4px";

      const codeEl = document.createElement("strong");
      codeEl.style.fontFamily = "monospace";
      codeEl.textContent = item.tracking_code;

      const badge = document.createElement("span");
      badge.style.background = color;
      badge.style.color = "#ffffff";
      badge.style.padding = "1px 6px";
      badge.style.borderRadius = "999px";
      badge.style.fontWeight = "600";
      badge.textContent = item.status;

      header.appendChild(codeEl);
      header.appendChild(badge);
      root.appendChild(header);

      const desc = document.createElement("p");
      desc.style.fontSize = "12px";
      desc.style.margin = "4px 0";
      desc.style.lineHeight = "1.35";
      desc.textContent = item.description;
      root.appendChild(desc);

      const meta = document.createElement("div");
      meta.style.fontSize = "11px";
      meta.style.color = "#475569";
      meta.style.marginTop = "6px";
      meta.style.borderTop = "1px solid #e2e8f0";
      meta.style.paddingTop = "4px";
      meta.style.lineHeight = "1.45";

      const wardLine = document.createElement("div");
      wardLine.textContent = `Ward: ${item.ward_name}`;
      const deptLine = document.createElement("div");
      deptLine.textContent = `Dept: ${item.department_name}`;
      const votesLine = document.createElement("div");
      votesLine.textContent = `Verifications: ${item.upvotes}`;

      meta.appendChild(wardLine);
      meta.appendChild(deptLine);
      meta.appendChild(votesLine);
      root.appendChild(meta);

      if (onTrackRef.current) {
        const trackBtn = document.createElement("button");
        trackBtn.type = "button";
        trackBtn.textContent = "Track / Generate RTI";
        trackBtn.style.marginTop = "8px";
        trackBtn.style.width = "100%";
        trackBtn.style.padding = "6px 8px";
        trackBtn.style.borderRadius = "6px";
        trackBtn.style.border = "none";
        trackBtn.style.background = "#2563eb";
        trackBtn.style.color = "#ffffff";
        trackBtn.style.fontSize = "11px";
        trackBtn.style.fontWeight = "600";
        trackBtn.style.cursor = "pointer";
        trackBtn.addEventListener("click", () => {
          onTrackRef.current?.(item.tracking_code, false);
        });
        root.appendChild(trackBtn);
      }

      marker.bindPopup(root);
      marker.addTo(layer);
    });

    if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    }
  }, [complaints]);

  function flyToPilot(coords, zoom) {
    mapInstanceRef.current?.flyTo(coords, zoom, { duration: 0.8 });
  }

  const hasActiveFilters = Boolean(wardId || category || status);

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center bg-slate-900/70 border border-slate-800 p-3 rounded-xl">
        <select
          value={wardId}
          onChange={(e) => setWardId(e.target.value)}
          className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white"
        >
          <option value="">All Wards</option>
          {wards.map((w) => (
            <option key={w.id} value={String(w.id)}>
              {w.name}
            </option>
          ))}
        </select>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white"
        >
          <option value="">All Categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white"
        >
          <option value="">All Statuses</option>
          <option value="Submitted">Submitted</option>
          <option value="Seen">Seen</option>
          <option value="In Progress">In Progress</option>
          <option value="Resolved">Resolved</option>
        </select>

        {hasActiveFilters && (
          <button
            onClick={() => {
              setWardId("");
              setCategory("");
              setStatus("");
            }}
            className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700"
          >
            <X className="w-3.5 h-3.5" /> Clear
          </button>
        )}

        <button
          onClick={loadComplaints}
          className="ml-auto flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {/* Pilot Zoom Shortcuts + Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap gap-2">
          {PILOT_VIEWS.map((view) => (
            <button
              key={view.label}
              onClick={() => flyToPilot(view.coords, view.zoom)}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
            >
              Jump: {view.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-slate-300">
          {Object.entries(STATUS_COLORS).map(([label, hex]) => (
            <span key={label} className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full inline-block"
                style={{ backgroundColor: hex }}
              />
              {label}
            </span>
          ))}
        </div>
      </div>

      {error && (
        <p className="text-sm text-red-400 bg-red-950/40 border border-red-500/30 rounded-xl p-3">
          {error}
        </p>
      )}

      {/* Map Container (isolate prevents Leaflet panes from overlapping sticky header) */}
      <div className="relative isolate rounded-2xl overflow-hidden border border-slate-800">
        <div ref={mapContainerRef} className="w-full h-[500px] z-0" />
        {loading && (
          <div className="absolute top-3 right-3 z-[400] bg-slate-900/90 text-slate-200 text-xs px-3 py-1.5 rounded-lg border border-slate-700">
            Loading pins...
          </div>
        )}
      </div>

      <p className="text-xs text-slate-400">
        Showing {complaints.length} public {complaints.length === 1 ? "report" : "reports"}. Click any pin to view photo evidence or jump to its RTI draft.
      </p>
    </div>
  );
}