"use client";

import { useEffect, useRef, useState } from "react";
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
} from "lucide-react";
import { submitComplaint } from "@/lib/api";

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
  { name: "Chikka Banaswadi", lat: "13.0110", lng: "77.6518" },
  { name: "Devanahalli", lat: "13.2473", lng: "77.7112" },
];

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
  const [imageFile, setImageFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [copied, setCopied] = useState(false);

  // Revoke object URLs to prevent browser memory leaks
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
      setError("Geolocation is not supported by your browser.");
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
        setError("Location permission denied. Use a pilot preset or enter coordinates manually.");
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
    if (trimmed.length < MIN_DESC || trimmed.length > MAX_DESC) {
      return setError(`Description must be between ${MIN_DESC} and ${MAX_DESC} characters.`);
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return setError("Please capture valid GPS coordinates first.");
    }
    if (
      lat < BENGALURU_BOUNDS.minLat ||
      lat > BENGALURU_BOUNDS.maxLat ||
      lng < BENGALURU_BOUNDS.minLng ||
      lng > BENGALURU_BOUNDS.maxLng
    ) {
      return setError(
        "Coordinates are outside the Bengaluru pilot area (Lat 12.7–13.5, Lng 77.3–78.0)."
      );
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

  if (receipt) {
    return (
      <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/30 p-6 space-y-4">
        <div className="flex items-center gap-2 text-emerald-400 font-semibold">
          <ShieldCheck className="w-5 h-5" />
          Submitted Anonymously — EXIF Metadata Stripped
        </div>

        <div className="bg-slate-900 rounded-xl p-4 border border-slate-800 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-slate-400 uppercase tracking-wider">Save Your Tracking Code</p>
            <p className="text-2xl font-mono font-bold text-white mt-1">{receipt.tracking_code}</p>
          </div>
          <button
            type="button"
            onClick={copyCode}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm text-white"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <div className="bg-slate-900/70 p-3 rounded-lg border border-slate-800">
            <span className="text-slate-400 block text-xs">Auto-Routed Ward</span>
            <span className="font-medium text-white">{receipt.ward_name}</span>
          </div>
          <div className="bg-slate-900/70 p-3 rounded-lg border border-slate-800">
            <span className="text-slate-400 block text-xs">Assigned Department</span>
            <span className="font-medium text-white">{receipt.department_name}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {onTrack && (
            <button
              type="button"
              onClick={() => onTrack(receipt.tracking_code, true)}
              className="py-2.5 px-4 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-medium text-sm flex items-center justify-center gap-2"
            >
              <FileText className="w-4 h-4" /> Track / Generate RTI
            </button>
          )}
          {onViewFeed && (
            <button
              type="button"
              onClick={onViewFeed}
              className="py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm flex items-center justify-center gap-2"
            >
              View in Public Feed <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setReceipt(null)}
          className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-sm"
        >
          Report Another Issue
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 space-y-5">
      <div className="flex items-center gap-2 text-xs text-emerald-400 bg-emerald-950/50 border border-emerald-500/30 rounded-lg px-3 py-2">
        <ShieldCheck className="w-4 h-4 shrink-0" />
        Zero login required. Photos are stripped of GPS/camera EXIF data in memory before storage.
      </div>

      {/* Category */}
      <div>
        <label className="block text-sm font-medium text-slate-300 mb-2">Issue Category</label>
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              type="button"
              key={cat}
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-1.5 rounded-full text-sm font-medium transition ${
                category === cat
                  ? "bg-blue-600 text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Photo */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-sm font-medium text-slate-300">Photo Evidence (Max 5 MB)</label>
          {imageFile && (
            <span className="text-xs text-slate-400">
              {(imageFile.size / (1024 * 1024)).toFixed(2)} MB
            </span>
          )}
        </div>

        {preview ? (
          <div className="relative rounded-xl overflow-hidden border border-slate-700 bg-slate-950/60 p-3 flex flex-col items-center gap-2">
            <img src={preview} alt="Preview" className="max-h-56 rounded-lg object-cover" />
            <button
              type="button"
              onClick={clearPhoto}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-red-950/60 hover:bg-red-900/70 text-red-300 border border-red-500/30"
            >
              <X className="w-3.5 h-3.5" /> Remove / Choose Different Photo
            </button>
          </div>
        ) : (
          <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-700 hover:border-blue-500 rounded-xl p-5 cursor-pointer bg-slate-950/50 transition">
            <div className="text-center text-slate-400">
              <Camera className="w-8 h-8 mx-auto mb-2 text-slate-500" />
              <p className="text-sm">Click to take a photo or choose an image</p>
              <p className="text-xs text-slate-500 mt-1">JPG, PNG, or WebP up to 5 MB</p>
            </div>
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

      {/* Location */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-slate-300">
            Location (Bengaluru Pilot Area)
          </label>
          <button
            type="button"
            onClick={detectLocation}
            disabled={locating}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-blue-600/20 text-blue-400 border border-blue-500/30 hover:bg-blue-600/30 disabled:opacity-50"
          >
            {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5" />}
            {locating ? "Detecting..." : "Use My GPS"}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {PILOT_PRESETS.map((p) => (
            <button
              type="button"
              key={p.name}
              onClick={() => {
                setLatitude(p.lat);
                setLongitude(p.lng);
                setError("");
              }}
              className="text-xs px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300"
            >
              Pilot Pin: {p.name}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <input
            type="number"
            step="any"
            placeholder="Latitude (e.g. 13.0110)"
            value={latitude}
            onChange={(e) => setLatitude(e.target.value)}
            required
            className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
          />
          <input
            type="number"
            step="any"
            placeholder="Longitude (e.g. 77.6518)"
            value={longitude}
            onChange={(e) => setLongitude(e.target.value)}
            required
            className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
          />
        </div>
      </div>

      {/* Description */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-sm font-medium text-slate-300">Issue Description</label>
          <span
            className={`text-xs ${
              trimmedLen > 0 && (trimmedLen < MIN_DESC || trimmedLen > MAX_DESC)
                ? "text-amber-400"
                : "text-slate-500"
            }`}
          >
            {trimmedLen}/{MAX_DESC} {trimmedLen < MIN_DESC ? `(min ${MIN_DESC})` : ""}
          </span>
        </div>
        <textarea
          rows={3}
          maxLength={MAX_DESC}
          required
          placeholder="Describe the exact landmark and severity (avoid sharing personal details)..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
        />
      </div>

      {error && (
        <p className="text-sm text-red-400 bg-red-950/40 border border-red-500/30 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-2"
      >
        {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
        {submitting ? "Stripping EXIF & Submitting..." : "Submit Anonymously"}
      </button>
    </form>
  );
}