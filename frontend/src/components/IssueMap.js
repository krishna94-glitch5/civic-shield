"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { RefreshCw, X, MapPin, AlertTriangle } from "lucide-react";
import { fetchComplaints } from "@/lib/api";

const STATUS_COLORS = {
  Submitted: "#f59e0b",     // Amber
  Seen: "#0284c7",          // Sky
  "In Progress": "#9333ea", // Purple
  Resolved: "#059669",      // Emerald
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

      const color = STATUS_COLORS[item.status] || "#2563eb";
      bounds.push([lat, lng]);

      const marker = L.circleMarker([lat, lng], {
        radius: 10,
        fillColor: color,
        color: "#ffffff",
        weight: 2.5,
        opacity: 1,
        fillOpacity: 0.95,
      });

      const root = document.createElement("div");
      root.style.width = "235px";
      root.style.fontFamily = "system-ui, sans-serif";
      root.style.color = "#0f172a";
      root.style.padding = "2px";

      const img = document.createElement("img");
      img.src = item.image_url;
      img.alt = item.category;
      img.style.width = "100%";
      img.style.height = "116px";
      img.style.objectFit = "cover";
      img.style.borderRadius = "10px";
      img.style.marginBottom = "8px";
      root.appendChild(img);

      const header = document.createElement("div");
      header.style.display = "flex";
      header.style.justifyContent = "space-between";
      header.style.alignItems = "center";
      header.style.fontSize = "11px";
      header.style.marginBottom = "6px";

      const codeEl = document.createElement("strong");
      codeEl.style.fontFamily = "monospace";
      codeEl.style.color = "#2563eb";
      codeEl.textContent = item.tracking_code;

      const badge = document.createElement("span");
      badge.style.background = color;
      badge.style.color = "#ffffff";
      badge.style.padding = "2px 8px";
      badge.style.borderRadius = "999px";
      badge.style.fontWeight = "700";
      badge.textContent = item.status;

      header.appendChild(codeEl);
      header.appendChild(badge);
      root.appendChild(header);

      const desc = document.createElement("p");
      desc.style.fontSize = "12px";
      desc.style.margin = "4px 0 8px";
      desc.style.lineHeight = "1.4";
      desc.style.color = "#334155";
      desc.textContent = item.description;
      root.appendChild(desc);

      const meta = document.createElement("div");
      meta.style.fontSize = "11px";
      meta.style.color = "#64748b";
      meta.style.borderTop = "1px solid #f1f5f9";
      meta.style.paddingTop = "6px";
      meta.style.lineHeight = "1.5";

      const wardLine = document.createElement("div");
      wardLine.textContent = `Ward: ${item.ward_name}`;
      const deptLine = document.createElement("div");
      deptLine.textContent = `Dept: ${item.department_name}`;
      const votesLine = document.createElement("div");
      const reviewInfo =
        Number(item.review_count) > 0
          ? ` • ${item.review_count} ground ${Number(item.review_count) === 1 ? "check" : "checks"}`
          : "";
      votesLine.textContent = `Verified: ${item.upvotes}${reviewInfo}`;

      meta.appendChild(wardLine);
      meta.appendChild(deptLine);
      meta.appendChild(votesLine);
      root.appendChild(meta);

      if (onTrackRef.current) {
        const trackBtn = document.createElement("button");
        trackBtn.type = "button";
        trackBtn.textContent = "Track Status / Generate RTI";
        trackBtn.style.marginTop = "10px";
        trackBtn.style.width = "100%";
        trackBtn.style.padding = "8px 10px";
        trackBtn.style.borderRadius = "10px";
        trackBtn.style.border = "none";
        trackBtn.style.background = "#2563eb";
        trackBtn.style.color = "#ffffff";
        trackBtn.style.fontSize = "12px";
        trackBtn.style.fontWeight = "700";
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
      map.fitBounds(bounds, { padding: [45, 45], maxZoom: 15 });
    }
  }, [complaints]);

  function flyToPilot(coords, zoom) {
    mapInstanceRef.current?.flyTo(coords, zoom, { duration: 0.75 });
  }

  const hasActiveFilters = Boolean(wardId || category || status);

  return (
    <div className="space-y-4">
      {/* Light Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-3">
        <div className="flex flex-wrap gap-2 items-center">
          <select
            value={wardId}
            onChange={(e) => setWardId(e.target.value)}
            className="bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none focus:border-blue-500"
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
            className="bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none focus:border-blue-500"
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
            className="bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer focus:outline-none focus:border-blue-500"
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
              className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 transition active:scale-95"
            >
              <X className="w-3.5 h-3.5" /> Reset
            </button>
          )}

          <button
            onClick={loadComplaints}
            className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 transition active:scale-95"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>

        {/* Pilot Jump Buttons + Status Legend */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {PILOT_VIEWS.map((view) => (
              <button
                key={view.label}
                onClick={() => flyToPilot(view.coords, view.zoom)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-blue-50/80 hover:bg-blue-100 text-blue-700 font-semibold transition active:scale-95"
              >
                <MapPin className="w-3 h-3" />
                {view.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-slate-600 font-semibold">
            {Object.entries(STATUS_COLORS).map(([label, hex]) => (
              <span key={label} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full inline-block ring-2 ring-white shadow-xs"
                  style={{ backgroundColor: hex }}
                />
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-center gap-3 text-sm text-red-700">
          <AlertTriangle className="w-5 h-5 shrink-0 text-red-500" />
          <span>{error}</span>
        </div>
      )}

      {/* Map Frame */}
      <div className="relative isolate rounded-3xl overflow-hidden border border-slate-200 bg-white shadow-md shadow-slate-900/5">
        <div ref={mapContainerRef} className="w-full h-[520px] z-0" />
        {loading && (
          <div className="absolute top-3 right-3 z-[400] bg-white/95 backdrop-blur text-slate-700 text-xs font-bold px-3.5 py-2 rounded-xl border border-slate-200 shadow-sm flex items-center gap-2">
            <div className="w-3 h-3 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
            Syncing pins...
          </div>
        )}
      </div>

      <p className="text-xs font-medium text-slate-500 px-1">
        Showing <strong className="text-slate-900">{complaints.length}</strong> live{" "}
        {complaints.length === 1 ? "pin" : "pins"} across Bengaluru. Click any marker to view photo
        evidence or jump to its RTI draft.
      </p>
    </div>
  );
}