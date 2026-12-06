"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Shield, PlusCircle, ListFilter, Search, Map as MapIcon } from "lucide-react";
import { fetchMeta } from "@/lib/api";
import ReportForm from "@/components/ReportForm";
import ComplaintFeed from "@/components/ComplaintFeed";
import TrackAndRti from "@/components/TrackAndRti";

const IssueMap = dynamic(() => import("@/components/IssueMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[500px] rounded-2xl border border-slate-800 bg-slate-900/70 flex items-center justify-center text-sm text-slate-400">
      Loading Bengaluru map...
    </div>
  ),
});

const FALLBACK_WARDS = [
  { id: 1, name: "Chikka Banaswadi" },
  { id: 2, name: "Devanahalli" },
];
const FALLBACK_CATEGORIES = ["Roads", "Water", "Waste", "Lights", "Drainage"];

export default function HomePage() {
  const [activeTab, setActiveTab] = useState("feed");
  const [refreshKey, setRefreshKey] = useState(0);
  const [wards, setWards] = useState(FALLBACK_WARDS);
  const [categories, setCategories] = useState(FALLBACK_CATEGORIES);
  const [trackRequest, setTrackRequest] = useState(null);

  useEffect(() => {
    fetchMeta()
      .then((data) => {
        if (Array.isArray(data.wards) && data.wards.length > 0) {
          setWards(data.wards);
        }
        if (Array.isArray(data.departments) && data.departments.length > 0) {
          setCategories(data.departments.map((d) => d.category));
        }
      })
      .catch(() => {
        // Keep fallback options if backend is still starting up
      });
  }, []);

  function openTracker(code, openRti = false) {
    setTrackRequest({ code, openRti, ts: Date.now() });
    setActiveTab("track");
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-950/90 sticky top-0 z-20 backdrop-blur">
        <div className="max-w-4xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-600/20 border border-blue-500/30">
              <Shield className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">Civic Shield</h1>
              <p className="text-xs text-slate-400">Anonymous Civic Reporting • Bengaluru Pilot</p>
            </div>
          </div>

          <nav className="flex flex-wrap gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800">
            <button
              onClick={() => setActiveTab("feed")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                activeTab === "feed" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <ListFilter className="w-4 h-4" /> Public Feed
            </button>
            <button
              onClick={() => setActiveTab("map")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                activeTab === "map" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <MapIcon className="w-4 h-4" /> Issue Map
            </button>
            <button
              onClick={() => setActiveTab("report")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                activeTab === "report" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <PlusCircle className="w-4 h-4" /> Report Issue
            </button>
            <button
              onClick={() => setActiveTab("track")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                activeTab === "track" ? "bg-blue-600 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <Search className="w-4 h-4" /> Track / RTI
            </button>
          </nav>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6">
        {activeTab === "feed" && (
          <ComplaintFeed
            refreshKey={refreshKey}
            wards={wards}
            categories={categories}
            onTrack={openTracker}
          />
        )}
        {activeTab === "map" && (
          <IssueMap
            refreshKey={refreshKey}
            wards={wards}
            categories={categories}
            onTrack={openTracker}
          />
        )}
        {activeTab === "report" && (
          <ReportForm
            categories={categories}
            onSuccess={() => setRefreshKey((k) => k + 1)}
            onTrack={openTracker}
            onViewFeed={() => setActiveTab("feed")}
          />
        )}
        {activeTab === "track" && <TrackAndRti initialRequest={trackRequest} />}
      </main>
    </div>
  );
}