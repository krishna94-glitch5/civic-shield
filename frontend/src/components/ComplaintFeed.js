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
} from "lucide-react";
import { fetchComplaints, upvoteComplaint, flagComplaint } from "@/lib/api";

const STATUS_STYLES = {
  Submitted: "bg-amber-500/20 text-amber-300 border-amber-500/30",
  Seen: "bg-sky-500/20 text-sky-300 border-sky-500/30",
  "In Progress": "bg-purple-500/20 text-purple-300 border-purple-500/30",
  Resolved: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
};

export default function ComplaintFeed({
  refreshKey,
  wards = [],
  categories = ["Roads", "Water", "Waste", "Lights", "Drainage"],
  onTrack,
}) {
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [wardId, setWardId] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [busyId, setBusyId] = useState(null);

  function showNotice(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(""), 3000);
  }

  async function loadFeed() {
    setLoading(true);
    setError("");
    try {
      const data = await fetchComplaints({ ward_id: wardId, category, status });
      setComplaints(data.complaints || []);
    } catch {
      setError("Could not reach the backend server. Make sure Express is running on port 5000.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadFeed();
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

  async function handleUpvote(item) {
    if (busyId === item.id) return;
    setBusyId(item.id);
    try {
      const updated = await upvoteComplaint(item.id);
      setComplaints((prev) =>
        prev.map((c) =>
          c.id === item.id
            ? { ...c, upvotes: updated.upvotes, user_action: updated.user_action }
            : c
        )
      );
      if (item.user_action === "flag") {
        showNotice("Switched from Flag to Verified.");
      }
    } catch (err) {
      showNotice(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleFlag(item) {
    if (busyId === item.id) return;
    setBusyId(item.id);
    try {
      const updated = await flagComplaint(item.id);
      if (updated.is_hidden) {
        setComplaints((prev) => prev.filter((c) => c.id !== item.id));
        showNotice("Report hidden after reaching community flag threshold.");
      } else {
        setComplaints((prev) =>
          prev.map((c) =>
            c.id === item.id
              ? { ...c, upvotes: updated.upvotes, user_action: updated.user_action }
              : c
          )
        );
        if (updated.user_action === "flag") {
          showNotice(
            item.user_action === "upvote"
              ? "Removed verification and flagged report."
              : "Report flagged for community moderation."
          );
        } else {
          showNotice("Flag removed.");
        }
      }
    } catch (err) {
      showNotice(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Search + Filters */}
      <div className="bg-slate-900/70 border border-slate-800 p-3 rounded-xl space-y-2.5">
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search landmark, description, or tracking code..."
              className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white"
          >
            <option value="newest">Sort: Newest</option>
            <option value="upvotes">Sort: Most Verified</option>
          </select>

          <button
            onClick={loadFeed}
            className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>

        <div className="flex flex-wrap gap-2 items-center">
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
              onClick={clearFilters}
              className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700"
            >
              <X className="w-3.5 h-3.5" /> Clear
            </button>
          )}

          <span className="ml-auto text-xs text-slate-500">
            {visibleComplaints.length} {visibleComplaints.length === 1 ? "report" : "reports"}
          </span>
        </div>
      </div>

      {notice && (
        <p className="text-xs text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-xl px-3 py-2">
          {notice}
        </p>
      )}

      {error && (
        <p className="text-sm text-red-400 bg-red-950/40 border border-red-500/30 rounded-xl p-3">
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-center text-slate-400 py-10">Loading public reports...</p>
      ) : visibleComplaints.length === 0 && !error ? (
        <div className="text-center text-slate-400 py-10 border border-dashed border-slate-800 rounded-2xl space-y-2">
          <p>No reports match these filters yet.</p>
          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
            >
              Reset all filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleComplaints.map((item) => {
            const hasUpvoted = item.user_action === "upvote";
            const hasFlagged = item.user_action === "flag";
            const isBusy = busyId === item.id;

            return (
              <article
                key={item.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden flex flex-col"
              >
                <img
                  src={item.image_url}
                  alt={item.category}
                  loading="lazy"
                  className="w-full h-48 object-cover bg-slate-950"
                />
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono text-slate-400">{item.tracking_code}</span>
                      <span
                        className={`text-xs px-2.5 py-0.5 rounded-full border ${
                          STATUS_STYLES[item.status] || "bg-slate-800 text-slate-300"
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>

                    <p className="text-sm text-slate-100">{item.description}</p>

                    <div className="flex flex-wrap gap-2 text-xs text-slate-400 pt-1">
                      <span className="flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-md">
                        <MapPin className="w-3.5 h-3.5 text-blue-400" />
                        {item.ward_name}
                      </span>
                      <span className="flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-md">
                        <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                        {item.department_name}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-800">
                    <button
                      onClick={() => handleUpvote(item)}
                      disabled={isBusy}
                      title={hasUpvoted ? "Click to remove verification" : "Verify this issue"}
                      className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg transition disabled:opacity-50 ${
                        hasUpvoted
                          ? "bg-blue-600/30 text-blue-300 border border-blue-500/40 hover:bg-blue-600/40"
                          : "bg-slate-800 hover:bg-blue-600/30 hover:text-blue-300 text-slate-200"
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      {hasUpvoted ? `Verified (${item.upvotes})` : `Verify (${item.upvotes})`}
                    </button>

                    <div className="flex items-center gap-1.5">
                      {onTrack && (
                        <button
                          onClick={() => onTrack(item.tracking_code, false)}
                          title="View timeline or generate RTI draft"
                          className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border border-amber-500/30 transition"
                        >
                          <FileText className="w-3.5 h-3.5" /> Track / RTI
                        </button>
                      )}

                      <button
                        onClick={() => handleFlag(item)}
                        disabled={isBusy}
                        title={hasFlagged ? "Click to remove flag" : "Flag spam or abusive content"}
                        className={`flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg transition disabled:opacity-50 ${
                          hasFlagged
                            ? "text-red-300 bg-red-950/50 border border-red-500/40 hover:bg-red-950/70"
                            : "text-slate-400 hover:text-red-400 hover:bg-red-950/30"
                        }`}
                      >
                        <Flag className="w-3.5 h-3.5" />
                        {hasFlagged ? "Flagged" : "Flag"}
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}