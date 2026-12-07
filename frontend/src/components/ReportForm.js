"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Camera,
  MapPin,
  ShieldCheck,
  Copy,
  Check,
  Loader2,
  X,
  FileText,
  ArrowRight,
  Car,
  Droplets,
  Trash2,
  Lightbulb,
  Waves,
  Crosshair,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { submitComplaint } from "@/lib/api";

const LocationPickerMap = dynamic(() => import("@/components/LocationPickerMap"), {
  ssr: false,
  loading: () => (
    <div className="h-56 rounded-2xl border border-slate-200 bg-slate-100 flex items-center justify-center text-xs font-medium text-slate-500">
      Loading Bengaluru map picker...
    </div>
  ),
});

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const MIN_DESC = 10;
const MAX_DESC = 1000;

const BENGALURU_BOUNDS = {
  minLat: 12.7,
  maxLat: 13.5,
  minLng: 77.3,
  maxLng: 78.0,
};

const PILOT_PRESETS = [
  { name: "Chikka Banaswadi", lat: "13.011000", lng: "77.651800" },
  { name: "Devanahalli", lat: "13.247300", lng: "77.711200" },
];

const CATEGORY_ICONS = {
  Roads: Car,
  Water: Droplets,
  Waste: Trash2,
  Lights: Lightbulb,
  Drainage: Waves,
};

export default function ReportForm({
  categories = ["Roads", "Water", "Waste", "Lights", "Drainage"],
  onSuccess,
  onTrack,
  onViewFeed,
}) {
  const fileInputRef = useRef(null);

  const [category, setCategory] = useState(categories[0] || "Roads");
  const [description, setDescription] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [showManualCoords, setShowManualCoords] = useState(false);

  const [imageFile, setImageFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Only image files (JPG, PNG, WebP) are allowed.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("Photo is too large. Please choose an image under 5 MB.");
      e.target.value = "";
      return;
    }

    setError("");
    setImageFile(file);
    setPreview(URL.createObjectURL(file));
  }

  function clearPhoto() {
    setImageFile(null);
    setPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function detectLocation() {
    if (!navigator.geolocation) {
      setError("Geolocation is not supported by your browser. Tap the map to drop a pin.");
      return;
    }
    setLocating(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setLocating(false);
      },
      () => {
        setError("Location permission denied. Tap anywhere on the map or pick a pilot ward.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    const trimmed = description.trim();
    const lat = Number.parseFloat(latitude);
    const lng = Number.parseFloat(longitude);

    if (!imageFile) {
      return setError("Please attach a photo of the issue.");
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return setError("Please tap the map or press 'Use My GPS' to mark the issue location.");
    }
    if (
      lat < BENGALURU_BOUNDS.minLat ||
      lat > BENGALURU_BOUNDS.maxLat ||
      lng < BENGALURU_BOUNDS.minLng ||
      lng > BENGALURU_BOUNDS.maxLng
    ) {
      return setError(
        "Pinned spot is outside the Bengaluru pilot area (Lat 12.7–13.5, Lng 77.3–78.0)."
      );
    }
    if (trimmed.length < MIN_DESC || trimmed.length > MAX_DESC) {
      return setError(`Description must be between ${MIN_DESC} and ${MAX_DESC} characters.`);
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("image", imageFile);
      formData.append("category", category);
      formData.append("description", trimmed);
      formData.append("latitude", String(lat));
      formData.append("longitude", String(lng));

      const data = await submitComplaint(formData);
      setReceipt(data.complaint);
      setDescription("");
      setLatitude("");
      setLongitude("");
      clearPhoto();
      if (onSuccess) onSuccess();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function copyCode() {
    navigator.clipboard.writeText(receipt.tracking_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const trimmedLen = description.trim().length;
  const hasPin = Number.isFinite(Number.parseFloat(latitude)) && Number.isFinite(Number.parseFloat(longitude));

  // Celebratory Receipt Screen
  if (receipt) {
    return (
      <div className="max-w-2xl mx-auto animate-fade-up rounded-3xl border border-emerald-200 bg-white shadow-xl shadow-emerald-900/5 overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 p-6 text-white flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center shrink-0 animate-pop">
            <CheckCircle2 className="w-7 h-7 text-white" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight">
              Submitted Anonymously!
            </h2>
            <p className="text-xs text-emerald-100 mt-0.5">
              EXIF camera/GPS metadata stripped • Auto-routed via PostGIS
            </p>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Save Your Anonymous Tracking Code
              </p>
              <p className="text-2xl font-mono font-extrabold text-slate-900 mt-1">
                {receipt.tracking_code}
              </p>
            </div>
            <button
              type="button"
              onClick={copyCode}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs transition active:scale-95"
            >
              {copied ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              {copied ? "Copied!" : "Copy Code"}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div className="bg-blue-50/70 p-3.5 rounded-2xl border border-blue-100">
              <span className="text-blue-600 font-semibold block text-[11px] uppercase tracking-wider">
                Auto-Routed Ward
              </span>
              <span className="font-bold text-slate-900 mt-0.5 block">{receipt.ward_name}</span>
            </div>
            <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
              <span className="text-slate-500 font-semibold block text-[11px] uppercase tracking-wider">
                Assigned Department
              </span>
              <span className="font-bold text-slate-900 mt-0.5 block">
                {receipt.department_name}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            {onTrack && (
              <button
                type="button"
                onClick={() => onTrack(receipt.tracking_code, true)}
                className="py-3 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition active:scale-[0.98]"
              >
                <FileText className="w-4 h-4 text-amber-600" /> Track / Generate RTI
              </button>
            )}
            {onViewFeed && (
              <button
                type="button"
                onClick={onViewFeed}
                className="py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition active:scale-[0.98]"
              >
                View in Public Feed <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setReceipt(null)}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md shadow-blue-600/20 transition active:scale-[0.99]"
          >
            Report Another Civic Issue
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="space-y-1">
        <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
          Report a Civic Issue
        </h2>
        <p className="text-sm text-slate-500">
          100% anonymous — no account needed. Takes less than 30 seconds.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-slate-200/90 bg-white shadow-sm p-5 sm:p-6 space-y-6"
      >
        {/* Privacy Reassurance Strip */}
        <div className="flex items-start gap-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200/80 rounded-2xl px-3.5 py-3">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>
            <strong>Privacy Protected:</strong> Zero login required. Your photo&apos;s camera model
            and hidden GPS EXIF tags are wiped in memory before upload.
          </span>
        </div>

        {/* Step 1: Category Icon Tiles */}
        <div className="space-y-2.5">
          <label className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] flex items-center justify-center font-bold">
              1
            </span>
            What kind of issue is it?
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {categories.map((cat) => {
              const Icon = CATEGORY_ICONS[cat] || MapPin;
              const selected = category === cat;
              return (
                <button
                  type="button"
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl border text-xs font-bold transition-all duration-200 active:scale-95 ${
                    selected
                      ? "bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/25 -translate-y-0.5"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50/70 hover:border-blue-200 hover:text-blue-700"
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{cat}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: Photo Evidence */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] flex items-center justify-center font-bold">
                2
              </span>
              Add Photo Evidence
            </label>
            {imageFile && (
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md">
                {(imageFile.size / (1024 * 1024)).toFixed(2)} MB • Ready
              </span>
            )}
          </div>

          {preview ? (
            <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 p-3 flex flex-col items-center gap-3">
              <img
                src={preview}
                alt="Issue Preview"
                className="max-h-60 rounded-xl object-cover shadow-xs"
              />
              <button
                type="button"
                onClick={clearPhoto}
                className="inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 transition active:scale-95"
              >
                <X className="w-3.5 h-3.5" /> Remove / Choose Different Photo
              </button>
            </div>
          ) : (
            <label className="group flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-2xl p-7 cursor-pointer bg-slate-50/70 hover:bg-blue-50/40 transition-all">
              <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-center mb-3 group-hover:scale-110 group-hover:border-blue-200 transition-transform">
                <Camera className="w-6 h-6 text-blue-600" />
              </div>
              <p className="text-sm font-bold text-slate-800">
                Tap to take a photo or upload from gallery
              </p>
              <p className="text-xs text-slate-500 mt-1">JPG, PNG, or WebP up to 5 MB</p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          )}
        </div>

        {/* Step 3: Tap-on-Map Location Picker */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] flex items-center justify-center font-bold">
                3
              </span>
              Pin Location on Map
            </label>

            <button
              type="button"
              onClick={detectLocation}
              disabled={locating}
              className="inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 disabled:opacity-50 transition active:scale-95"
            >
              {locating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Crosshair className="w-3.5 h-3.5" />
              )}
              {locating ? "Locating..." : "Use My GPS"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-400">Quick Pilot Pins:</span>
            {PILOT_PRESETS.map((p) => (
              <button
                type="button"
                key={p.name}
                onClick={() => {
                  setLatitude(p.lat);
                  setLongitude(p.lng);
                  setError("");
                }}
                className="text-xs font-semibold px-3 py-1 rounded-full bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 transition active:scale-95"
              >
                {p.name}
              </button>
            ))}
          </div>

          <LocationPickerMap
            latitude={latitude}
            longitude={longitude}
            onSelect={(lat, lng) => {
              setLatitude(lat);
              setLongitude(lng);
              setError("");
            }}
          />

          {/* Compact Selected Pin Status + Optional Manual Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            {hasPin ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                <MapPin className="w-3.5 h-3.5" />
                Pinned: {Number(latitude).toFixed(4)}, {Number(longitude).toFixed(4)}
              </span>
            ) : (
              <span className="text-slate-400">No pin dropped yet</span>
            )}

            <button
              type="button"
              onClick={() => setShowManualCoords((v) => !v)}
              className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-slate-800"
            >
              {showManualCoords ? "Hide" : "Enter"} coordinates manually
              {showManualCoords ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {showManualCoords && (
            <div className="grid grid-cols-2 gap-3 pt-1">
              <input
                type="number"
                step="any"
                placeholder="Latitude (e.g. 13.0110)"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              <input
                type="number"
                step="any"
                placeholder="Longitude (e.g. 77.6518)"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>
          )}
        </div>

        {/* Step 4: Description */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] flex items-center justify-center font-bold">
                4
              </span>
              Describe Landmark &amp; Issue
            </label>
            <span
              className={`text-xs font-semibold ${
                trimmedLen > 0 && trimmedLen < MIN_DESC
                  ? "text-amber-600"
                  : trimmedLen >= MIN_DESC
                  ? "text-emerald-600"
                  : "text-slate-400"
              }`}
            >
              {trimmedLen}/{MAX_DESC} {trimmedLen < MIN_DESC ? `(min ${MIN_DESC})` : "✓"}
            </span>
          </div>
          <textarea
            rows={3}
            maxLength={MAX_DESC}
            required
            placeholder="Example: Deep pothole right outside Banaswadi Main Rd bus stop causing waterlogging..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
          />
        </div>

        {error && (
          <div className="flex items-center gap-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-500" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 text-white font-bold text-sm shadow-lg shadow-blue-600/25 hover:shadow-xl hover:-translate-y-0.5 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          {submitting ? "Stripping EXIF & Auto-Routing..." : "Submit Report Anonymously"}
        </button>
      </form>
    </div>
  );
}