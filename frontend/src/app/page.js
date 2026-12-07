"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  PlusCircle,
  ListFilter,
  Search,
  Map as MapIcon,
  ShieldCheck,
  CheckCircle2,
  ThumbsUp,
  FileWarning,
  Sparkles,
  LogIn,
  LogOut,
  BadgeCheck,
} from "lucide-react";
import { fetchComplaints, fetchMeta } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import ReportForm from "@/components/ReportForm";
import ComplaintFeed from "@/components/ComplaintFeed";
import TrackAndRti from "@/components/TrackAndRti";
import AuthModal from "@/components/AuthModal";

const IssueMap = dynamic(() => import("@/components/IssueMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[520px] rounded-3xl border border-slate-200 bg-white shadow-sm flex flex-col items-center justify-center gap-3 text-sm text-slate-500">
      <div className="w-8 h-8 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
      Loading interactive Bengaluru map...
    </div>
  ),
});

const FALLBACK_WARDS = [
  { id: 1, name: "Chikka Banaswadi" },
  { id: 2, name: "Devanahalli" },
];
const FALLBACK_CATEGORIES = ["Roads", "Water", "Waste", "Lights", "Drainage"];

function AnimatedNumber({ value }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    const target = Number(value) || 0;
    if (target === 0) {
      setDisplay(0);
      return;
    }
    let frame = 0;
    const totalFrames = 24;
    const timer = setInterval(() => {
      frame += 1;
      const eased = 1 - Math.pow(1 - frame / totalFrames, 3);
      setDisplay(Math.round(target * eased));
      if (frame >= totalFrames) clearInterval(timer);
    }, 20);
    return () => clearInterval(timer);
  }, [value]);

  return <span>{display}</span>;
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState("feed");
  const [refreshKey, setRefreshKey] = useState(0);
  const [statsKey, setStatsKey] = useState(0);
  const [wards, setWards] = useState(FALLBACK_WARDS);
  const [categories, setCategories] = useState(FALLBACK_CATEGORIES);
  const [trackRequest, setTrackRequest] = useState(null);
  const [stats, setStats] = useState({ total: 0, verifications: 0, resolved: 0 });

  const [user, setUser] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authReason, setAuthReason] = useState("");

  // Sync Supabase auth session without redundant feed reloads on initial mount
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setUser(data?.session?.user || null);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user || null);
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") {
        setRefreshKey((k) => k + 1);
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    fetchMeta()
      .then((data) => {
        if (Array.isArray(data.wards) && data.wards.length > 0) setWards(data.wards);
        if (Array.isArray(data.departments) && data.departments.length > 0) {
          setCategories(data.departments.map((d) => d.category));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchComplaints()
      .then((data) => {
        const list = data.complaints || [];
        setStats({
          total: list.length,
          verifications: list.reduce((sum, item) => sum + (Number(item.upvotes) || 0), 0),
          resolved: list.filter((item) => item.status === "Resolved").length,
        });
      })
      .catch(() => {});
  }, [refreshKey, statsKey]);

  function requireAuth(reason) {
    setAuthReason(reason || "");
    setAuthModalOpen(true);
  }

  async function handleSignOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setUser(null);
    setRefreshKey((k) => k + 1);
  }

  function openTracker(code, openRti = false) {
    setTrackRequest({ code, openRti, ts: Date.now() });
    setActiveTab("track");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function switchTab(tab) {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const navItems = [
    { id: "feed", label: "Public Feed", icon: ListFilter },
    { id: "map", label: "Issue Map", icon: MapIcon },
    { id: "track", label: "Track / RTI", icon: Search },
  ];

  const citizenName =
    user?.user_metadata?.display_name ||
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.email?.split("@")[0] ||
    "Citizen";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-24 md:pb-12">
      {/* Frosted Light Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => switchTab("feed")}
            className="flex items-center gap-2.5 group text-left"
          >
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 p-1 flex items-center justify-center shadow-xs group-hover:scale-105 transition-all">
              <img
                src="/icon.png"
                alt="Civic Shield"
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
            <div className="hidden sm:block">
              <span className="block text-base font-extrabold tracking-tight text-slate-900 leading-tight">
                Civic Shield
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                Bengaluru Anonymous Civic Portal
              </span>
            </div>
          </button>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1 bg-slate-100/90 p-1 rounded-2xl border border-slate-200/70">
            {navItems.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => switchTab(id)}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold transition-all duration-200 ${
                    active
                      ? "bg-white text-blue-700 shadow-sm ring-1 ring-slate-200/80"
                      : "text-slate-600 hover:text-slate-900 hover:bg-white/60"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                </button>
              );
            })}
          </nav>

          {/* Auth + Primary CTA */}
          <div className="flex items-center gap-2">
            {user ? (
              <div className="flex items-center gap-1.5 bg-blue-50 border border-blue-200/80 rounded-xl pl-2.5 pr-1.5 py-1">
                <BadgeCheck className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="text-xs font-bold text-slate-800 max-w-[90px] truncate">
                  {citizenName}
                </span>
                <button
                  onClick={handleSignOut}
                  title="Sign out"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-white transition"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => requireAuth("")}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200/80 transition active:scale-95"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </button>
            )}

            <button
              onClick={() => switchTab("report")}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all duration-200 active:scale-95 ${
                activeTab === "report"
                  ? "bg-slate-900 text-white shadow-md"
                  : "bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-md shadow-blue-600/25 hover:-translate-y-0.5"
              }`}
            >
              <PlusCircle className="w-4 h-4" />
              <span>Report</span>
            </button>
          </div>
        </div>
      </header>

      {/* Interactive Hero Strip */}
      {(activeTab === "feed" || activeTab === "map") && (
        <section className="relative overflow-hidden border-b border-slate-200/80 bg-white">
          <div className="absolute inset-0 bg-civic-grid opacity-70 pointer-events-none" />
          <div className="absolute -top-20 -right-16 w-72 h-72 rounded-full bg-blue-400/15 blur-3xl animate-float-slow pointer-events-none" />
          <div className="absolute -bottom-24 -left-16 w-72 h-72 rounded-full bg-emerald-400/15 blur-3xl animate-float-slow pointer-events-none" />

          <div className="relative max-w-5xl mx-auto px-4 py-8 md:py-10">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
              <div className="space-y-3 max-w-xl animate-fade-up">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  Report Anonymously • Ground-Checked by Real Citizens
                </div>

                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 leading-tight">
                  Report without fear. Verify with{" "}
                  <span className="bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
                    real neighbours.
                  </span>
                </h1>

                <p className="text-sm text-slate-600 leading-relaxed">
                  Submit civic issues with zero login and EXIF stripped. Verified Bengaluru
                  residents confirm what&apos;s real, track BBMP/BWSSB progress, and review if fixes
                  actually worked.
                </p>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    onClick={() => switchTab("report")}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-md shadow-blue-600/25 hover:-translate-y-0.5 active:scale-95 transition-all"
                  >
                    <Sparkles className="w-4 h-4" />
                    Report Anonymously
                  </button>
                  <button
                    onClick={() => switchTab(activeTab === "feed" ? "map" : "feed")}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-sm font-semibold shadow-xs hover:-translate-y-0.5 active:scale-95 transition-all"
                  >
                    {activeTab === "feed" ? (
                      <>
                        <MapIcon className="w-4 h-4 text-blue-600" /> Explore Live Map
                      </>
                    ) : (
                      <>
                        <ListFilter className="w-4 h-4 text-blue-600" /> Switch to Feed
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Animated Live Impact Cards */}
              <div
                className="grid grid-cols-3 gap-3 md:w-[340px] shrink-0 animate-fade-up"
                style={{ animationDelay: "90ms" }}
              >
                <div className="rounded-2xl bg-white/90 backdrop-blur border border-slate-200/90 p-3.5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center mb-2">
                    <FileWarning className="w-4 h-4" />
                  </div>
                  <p className="text-2xl font-extrabold text-slate-900">
                    <AnimatedNumber value={stats.total} />
                  </p>
                  <p className="text-[11px] font-medium text-slate-500 mt-0.5">Public Reports</p>
                </div>

                <div className="rounded-2xl bg-white/90 backdrop-blur border border-slate-200/90 p-3.5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center mb-2">
                    <ThumbsUp className="w-4 h-4" />
                  </div>
                  <p className="text-2xl font-extrabold text-slate-900">
                    <AnimatedNumber value={stats.verifications} />
                  </p>
                  <p className="text-[11px] font-medium text-slate-500 mt-0.5">Verified</p>
                </div>

                <div className="rounded-2xl bg-white/90 backdrop-blur border border-slate-200/90 p-3.5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <p className="text-2xl font-extrabold text-slate-900">
                    <AnimatedNumber value={stats.resolved} />
                  </p>
                  <p className="text-[11px] font-medium text-slate-500 mt-0.5">Resolved</p>
                </div>

                <div className="col-span-3 flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-500 bg-slate-100/80 rounded-xl py-1.5 px-3 border border-slate-200/70">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Zero login to report • Real verified citizens for votes &amp; reviews</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Main Content */}
      <main key={activeTab} className="max-w-5xl mx-auto px-4 py-6 animate-fade-up">
        {activeTab === "feed" && (
          <ComplaintFeed
            refreshKey={refreshKey}
            wards={wards}
            categories={categories}
            user={user}
            onRequireAuth={requireAuth}
            onTrack={openTracker}
            onVoteChange={() => setStatsKey((k) => k + 1)}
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
            onViewFeed={() => switchTab("feed")}
          />
        )}
        {activeTab === "track" && <TrackAndRti initialRequest={trackRequest} />}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-xl border-t border-slate-200 px-2 py-1.5 shadow-[0_-4px_20px_rgba(15,23,42,0.06)]">
        <div className="grid grid-cols-4 gap-1 max-w-md mx-auto">
          {[
            { id: "feed", label: "Feed", icon: ListFilter },
            { id: "map", label: "Map", icon: MapIcon },
            { id: "report", label: "Report", icon: PlusCircle },
            { id: "track", label: "Track", icon: Search },
          ].map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => switchTab(id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] font-semibold transition-all active:scale-90 ${
                  active ? "text-blue-600 bg-blue-50/90" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? "stroke-[2.4]" : ""}`} />
                {label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Sign-In / Sign-Up Modal */}
      <AuthModal
        open={authModalOpen}
        reason={authReason}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(signedInUser) => {
          setUser(signedInUser);
          setRefreshKey((k) => k + 1);
        }}
      />
    </div>
  );
}