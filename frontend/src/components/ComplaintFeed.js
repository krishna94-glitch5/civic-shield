"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ThumbsUp,
  Flag,
  MapPin,
  Building2,
  RefreshCw,
  Search,
  FileText,
  X,
  ZoomIn,
  Car,
  Droplets,
  Trash2,
  Lightbulb,
  Waves,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Clock,
  BadgeCheck,
  MessageSquare,
} from "lucide-react";
import { fetchComplaints, upvoteComplaint, flagComplaint } from "@/lib/api";
import ReviewModal from "@/components/ReviewModal";

const STATUS_META = {
  Submitted: {
    pill: "bg-amber-50 text-amber-700 border-amber-200",
    dot: "bg-amber-500",
  },
  Seen: {
    pill: "bg-sky-50 text-sky-700 border-sky-200",
    dot: "bg-sky-500",
  },
  "In Progress": {
    pill: "bg-purple-50 text-purple-700 border-purple-200",
    dot: "bg-purple-500",
  },
  Resolved: {
    pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-500",
  },
};

const CATEGORY_ICONS = {
  Roads: Car,
  Water: Droplets,
  Waste: Trash2,
  Lights: Lightbulb,
  Drainage: Waves,
};

function formatTimeAgo(dateString) {
  const date = new Date(dateString);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export default function ComplaintFeed({
  refreshKey,
  wards = [],
  categories = ["Roads", "Water", "Waste", "Lights", "Drainage"],
  user,
  onRequireAuth,
  onTrack,
  onVoteChange,
}) {
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);

  const [wardId, setWardId] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("newest");

  const [busyId, setBusyId] = useState(null);
  const [popKey, setPopKey] = useState("");
  const [lightboxItem, setLightboxItem] = useState(null);
  const [reviewTarget, setReviewTarget] = useState(null);

  function showToast(text, tone = "info") {
    setToast({ text, tone, id: Date.now() });
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!lightboxItem) return;
    const onKey = (e) => {
      if (e.key === "Escape") setLightboxItem(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxItem]);

  async function loadFeed(isManual = false) {
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const data = await fetchComplaints({ ward_id: wardId, category, status });
      setComplaints(data.complaints || []);
    } catch {
      setError("Could not reach the backend server. Make sure Express is running on port 5000.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadFeed(false);
  }, [wardId, category, status, refreshKey]);

  const visibleComplaints = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? complaints.filter((c) =>
          [c.tracking_code, c.description, c.ward_name, c.department_name, c.category]
            .filter(Boolean)
            .some((field) => field.toLowerCase().includes(q))
        )
      : complaints;

    return [...filtered].sort((a, b) => {
      if (sortBy === "upvotes") {
        return b.upvotes - a.upvotes || new Date(b.created_at) - new Date(a.created_at);
      }
      return new Date(b.created_at) - new Date(a.created_at);
    });
  }, [complaints, search, sortBy]);

  const hasActiveFilters = Boolean(wardId || category || status || search.trim());

  function clearFilters() {
    setWardId("");
    setCategory("");
    setStatus("");
    setSearch("");
  }

  function triggerPop(key) {
    setPopKey(key);
    setTimeout(() => setPopKey(""), 380);
  }

  async function handleUpvote(item) {
    if (!user) {
      onRequireAuth?.("Sign in as a verified citizen to confirm this civic issue.");
      return;
    }
    if (busyId === item.id) return;
    setBusyId(item.id);
    try {
      const updated = await upvoteComplaint(item.id);
      triggerPop(`up-${item.id}`);
      setComplaints((prev) =>
        prev.map((c) =>
          c.id === item.id
            ? { ...c, upvotes: updated.upvotes, user_action: updated.user_action }
            : c
        )
      );
      onVoteChange?.();
      if (updated.user_action === "upvote") {
        showToast(
          item.user_action === "flag" ? "Switched to Verified." : "Issue verified!",
          "success"
        );
      } else {
        showToast("Verification removed.", "info");
      }
    } catch (err) {
      if (err.status === 401) onRequireAuth?.(err.message);
      else showToast(err.message, "warn");
    } finally {
      setBusyId(null);
    }
  }

  async function handleFlag(item) {
    if (!user) {
      onRequireAuth?.("Sign in as a verified citizen to flag spam or false reports.");
      return;
    }
    if (busyId === item.id) return;
    setBusyId(item.id);
    try {
      const updated = await flagComplaint(item.id);
      triggerPop(`flag-${item.id}`);
      if (updated.is_hidden) {
        setComplaints((prev) => prev.filter((c) => c.id !== item.id));
        onVoteChange?.();
        showToast("Report hidden after reaching community flag threshold.", "warn");
      } else {
        setComplaints((prev) =>
          prev.map((c) =>
            c.id === item.id
              ? { ...c, upvotes: updated.upvotes, user_action: updated.user_action }
              : c
          )
        );
        onVoteChange?.();
        if (updated.user_action === "flag") {
          showToast(
            item.user_action === "upvote"
              ? "Removed verification and flagged report."
              : "Flagged for community review.",
            "warn"
          );
        } else {
          showToast("Flag removed.", "info");
        }
      }
    } catch (err) {
      if (err.status === 401) onRequireAuth?.(err.message);
      else showToast(err.message, "warn");
    } finally {
      setBusyId(null);
    }
  }

  function handleReviewSaved(complaintId, summary) {
    setComplaints((prev) =>
      prev.map((c) =>
        c.id === complaintId
          ? {
              ...c,
              review_count: summary.review_count,
              fixed_count: summary.fixed_count,
              avg_rating: summary.avg_rating,
            }
          : c
      )
    );
    showToast("Verified citizen ground check saved!", "success");
  }

  return (
    <div className="space-y-5">
      {/* Filter & Search Card */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-3.5">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            onClick={() => setCategory("")}
            className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all duration-200 active:scale-95 ${
              category === ""
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            All Issues
          </button>

          {categories.map((cat) => {
            const Icon = CATEGORY_ICONS[cat] || MapPin;
            const active = category === cat;
            return (
              <button
                key={cat}
                onClick={() => setCategory(active ? "" : cat)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all duration-200 active:scale-95 ${
                  active
                    ? "bg-blue-600 text-white shadow-sm shadow-blue-600/25"
                    : "bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {cat}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search landmark, street, or tracking code..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-8 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <select
            value={wardId}
            onChange={(e) => setWardId(e.target.value)}
            className="bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500 transition cursor-pointer"
          >
            <option value="">All Wards</option>
            {wards.map((w) => (
              <option key={w.id} value={String(w.id)}>
                {w.name}
              </option>
            ))}
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500 transition cursor-pointer"
          >
            <option value="">All Statuses</option>
            <option value="Submitted">Submitted</option>
            <option value="Seen">Seen</option>
            <option value="In Progress">In Progress</option>
            <option value="Resolved">Resolved</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:border-blue-500 transition cursor-pointer"
          >
            <option value="newest">Newest First</option>
            <option value="upvotes">Most Verified</option>
          </select>

          <button
            onClick={() => loadFeed(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-semibold transition active:scale-95"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>

          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold transition active:scale-95"
            >
              <X className="w-3.5 h-3.5" /> Reset
            </button>
          )}
        </div>
      </div>

      {!loading && !error && (
        <div className="flex items-center justify-between px-1">
          <p className="text-xs font-semibold text-slate-500">
            Showing <span className="text-slate-900">{visibleComplaints.length}</span> public{" "}
            {visibleComplaints.length === 1 ? "report" : "reports"}
          </p>
          <p className="text-xs text-slate-400">
            Click photo to zoom • Click Ground Checks for citizen reviews
          </p>
        </div>
      )}

      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-center gap-3 text-sm text-red-700">
          <AlertTriangle className="w-5 h-5 shrink-0 text-red-500" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="grid gap-5 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs"
            >
              <div className="h-52 skeleton-shimmer" />
              <div className="p-4 space-y-3">
                <div className="flex justify-between">
                  <div className="h-4 w-24 rounded-md skeleton-shimmer" />
                  <div className="h-5 w-20 rounded-full skeleton-shimmer" />
                </div>
                <div className="h-4 w-full rounded-md skeleton-shimmer" />
                <div className="h-4 w-2/3 rounded-md skeleton-shimmer" />
                <div className="pt-3 border-t border-slate-100 flex justify-between">
                  <div className="h-8 w-24 rounded-xl skeleton-shimmer" />
                  <div className="h-8 w-28 rounded-xl skeleton-shimmer" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : visibleComplaints.length === 0 && !error ? (
        <div className="text-center py-14 px-6 bg-white border border-dashed border-slate-300 rounded-3xl space-y-3 animate-fade-up">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Search className="w-6 h-6" />
          </div>
          <p className="text-base font-bold text-slate-800">No matching reports found</p>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Try clearing your filters or switching wards to see other civic issues reported in Bengaluru.
          </p>
          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="mt-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition active:scale-95"
            >
              Reset All Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {visibleComplaints.map((item, idx) => {
            const hasUpvoted = item.user_action === "upvote";
            const hasFlagged = item.user_action === "flag";
            const isBusy = busyId === item.id;
            const statusStyle = STATUS_META[item.status] || {
              pill: "bg-slate-100 text-slate-700 border-slate-200",
              dot: "bg-slate-400",
            };
            const CatIcon = CATEGORY_ICONS[item.category] || MapPin;
            const reviewCount = Number(item.review_count) || 0;
            const fixedCount = Number(item.fixed_count) || 0;

            return (
              <article
                key={item.id}
                style={{ animationDelay: `${Math.min(idx * 65, 390)}ms` }}
                className="group animate-fade-up rounded-2xl border border-slate-200/90 bg-white overflow-hidden shadow-xs hover:shadow-xl hover:shadow-slate-900/5 hover:-translate-y-1 transition-all duration-300 flex flex-col"
              >
                {/* Zoomable Image */}
                <div
                  onClick={() => setLightboxItem(item)}
                  className="relative h-52 bg-slate-100 overflow-hidden cursor-zoom-in"
                >
                  <img
                    src={item.image_url}
                    alt={item.category}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900/55 via-transparent to-transparent opacity-80" />

                  <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/95 backdrop-blur text-slate-800 text-xs font-bold shadow-sm">
                    <CatIcon className="w-3.5 h-3.5 text-blue-600" />
                    {item.category}
                  </span>

                  <span
                    className={`absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border shadow-sm backdrop-blur ${statusStyle.pill}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${statusStyle.dot}`} />
                    {item.status}
                  </span>

                  <div className="absolute bottom-3 inset-x-3 flex items-center justify-between text-white">
                    <span className="text-xs font-mono font-semibold bg-slate-900/60 backdrop-blur-md px-2.5 py-1 rounded-lg border border-white/15">
                      {item.tracking_code}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-slate-900/55 backdrop-blur-md px-2 py-1 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                      <ZoomIn className="w-3.5 h-3.5" /> Inspect
                    </span>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3.5">
                  <div className="space-y-3">
                    <p className="text-sm font-medium text-slate-800 leading-relaxed line-clamp-3">
                      {item.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 bg-blue-50/80 text-blue-700 font-semibold px-2.5 py-1 rounded-lg">
                        <MapPin className="w-3.5 h-3.5" />
                        {item.ward_name}
                      </span>
                      <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 font-medium px-2.5 py-1 rounded-lg">
                        <Building2 className="w-3.5 h-3.5 text-slate-500" />
                        {item.department_name}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-400 ml-auto font-medium">
                        <Clock className="w-3 h-3" />
                        {formatTimeAgo(item.created_at)}
                      </span>
                    </div>

                    {/* Citizen Ground-Truth Review Strip */}
                    <button
                      type="button"
                      onClick={() => setReviewTarget(item)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-semibold transition active:scale-[0.99] ${
                        fixedCount > 0
                          ? "bg-emerald-50/80 border-emerald-200 text-emerald-800 hover:bg-emerald-100/70"
                          : "bg-slate-50 border-slate-200/80 text-slate-700 hover:bg-blue-50/60 hover:border-blue-200"
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        {fixedCount > 0 ? (
                          <BadgeCheck className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <MessageSquare className="w-4 h-4 text-blue-600" />
                        )}
                        {reviewCount > 0
                          ? `${reviewCount} Citizen ${reviewCount === 1 ? "Check" : "Checks"}${
                              fixedCount > 0 ? ` • ${fixedCount} Confirmed Fixed` : ""
                            }`
                          : "Did this actually get fixed? Add ground check"}
                      </span>
                      <span className="text-[11px] font-bold text-blue-600">Reviews →</span>
                    </button>
                  </div>

                  {/* Interactive Action Footer */}
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <button
                      onClick={() => handleUpvote(item)}
                      disabled={isBusy}
                      className={`inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-xl transition-all duration-200 active:scale-95 disabled:opacity-50 ${
                        popKey === `up-${item.id}` ? "animate-pop" : ""
                      } ${
                        hasUpvoted
                          ? "bg-blue-600 text-white shadow-sm shadow-blue-600/30 hover:bg-blue-700"
                          : "bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                      }`}
                    >
                      <ThumbsUp className={`w-3.5 h-3.5 ${hasUpvoted ? "fill-white" : ""}`} />
                      <span>{hasUpvoted ? "Verified" : "Verify"}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[11px] ${
                          hasUpvoted ? "bg-white/20 text-white" : "bg-white text-slate-700"
                        }`}
                      >
                        {item.upvotes}
                      </span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      {onTrack && (
                        <button
                          onClick={() => onTrack(item.tracking_code, false)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80 transition-all active:scale-95"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Track / RTI
                        </button>
                      )}

                      <button
                        onClick={() => handleFlag(item)}
                        disabled={isBusy}
                        className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-2 rounded-xl transition-all active:scale-95 disabled:opacity-50 ${
                          popKey === `flag-${item.id}` ? "animate-pop" : ""
                        } ${
                          hasFlagged
                            ? "bg-red-50 text-red-600 border border-red-200 hover:bg-red-100"
                            : "text-slate-400 hover:text-red-600 hover:bg-red-50"
                        }`}
                      >
                        <Flag className={`w-3.5 h-3.5 ${hasFlagged ? "fill-red-500" : ""}`} />
                        <span className="hidden sm:inline">{hasFlagged ? "Flagged" : "Flag"}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Photo Lightbox */}
      {lightboxItem && (
        <div
          onClick={() => setLightboxItem(null)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-in bg-white rounded-3xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="relative bg-slate-950">
              <img
                src={lightboxItem.image_url}
                alt={lightboxItem.category}
                className="w-full max-h-[65vh] object-contain"
              />
              <button
                onClick={() => setLightboxItem(null)}
                className="absolute top-3 right-3 p-2 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white backdrop-blur transition active:scale-90"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 max-w-lg">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold text-blue-600">
                    {lightboxItem.tracking_code}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    • {lightboxItem.ward_name}
                  </span>
                </div>
                <p className="text-sm font-medium text-slate-800">{lightboxItem.description}</p>
              </div>
              {onTrack && (
                <button
                  onClick={() => {
                    const code = lightboxItem.tracking_code;
                    setLightboxItem(null);
                    onTrack(code, false);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition active:scale-95"
                >
                  <FileText className="w-3.5 h-3.5" /> Open Tracker &amp; RTI
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Citizen Ground-Check Reviews Modal */}
      <ReviewModal
        complaint={reviewTarget}
        user={user}
        onClose={() => setReviewTarget(null)}
        onRequireAuth={onRequireAuth}
        onReviewSaved={handleReviewSaved}
      />

      {/* Toast Notification */}
      {toast && (
        <div key={toast.id} className="fixed bottom-20 md:bottom-6 right-4 z-40 animate-toast-in">
          <div
            className={`flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl border text-xs font-semibold backdrop-blur-md ${
              toast.tone === "success"
                ? "bg-emerald-600 text-white border-emerald-500"
                : toast.tone === "warn"
                ? "bg-amber-500 text-white border-amber-400"
                : "bg-slate-900 text-white border-slate-800"
            }`}
          >
            {toast.tone === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}
    </div>
  );
}