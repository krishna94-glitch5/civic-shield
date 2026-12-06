"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Shield,
  Lock,
  LogOut,
  Eye,
  EyeOff,
  RefreshCw,
  ArrowLeft,
  Flag,
  ThumbsUp,
  Search,
  MapPin,
  Building2,
} from "lucide-react";
import {
  fetchAdminComplaints,
  updateComplaintStatus,
  updateComplaintVisibility,
} from "@/lib/api";

const STATUSES = ["Submitted", "Seen", "In Progress", "Resolved"];

const STATUS_STYLES = {
  Submitted: "bg-amber-500/20 text-amber-300 border-amber-500/30",
  Seen: "bg-sky-500/20 text-sky-300 border-sky-500/30",
  "In Progress": "bg-purple-500/20 text-purple-300 border-purple-500/30",
  Resolved: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
};

const STORAGE_KEY = "cs_admin_key";

export default function AdminPage() {
  const [adminKey, setAdminKey] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [unlocked, setUnlocked] = useState(false);

  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState(null);

  const [viewFilter, setViewFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");

  function showNotice(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(""), 3000);
  }

  async function loadDashboard(keyToUse) {
    setLoading(true);
    setAuthError("");
    try {
      const data = await fetchAdminComplaints(keyToUse);
      setComplaints(data.complaints || []);
      setAdminKey(keyToUse);
      setUnlocked(true);
      sessionStorage.setItem(STORAGE_KEY, keyToUse);
    } catch (err) {
      sessionStorage.removeItem(STORAGE_KEY);
      setUnlocked(false);
      setAdminKey("");
      setAuthError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (saved) {
      loadDashboard(saved);
    }
  }, []);

  function handleUnlock(e) {
    e.preventDefault();
    if (!keyInput.trim()) return;
    loadDashboard(keyInput.trim());
  }

  function handleLock() {
    sessionStorage.removeItem(STORAGE_KEY);
    setAdminKey("");
    setKeyInput("");
    setComplaints([]);
    setUnlocked(false);
    setAuthError("");
  }

  async function handleStatusChange(item, nextStatus) {
    if (nextStatus === item.status || busyId === item.id) return;
    setBusyId(item.id);
    try {
      const updated = await updateComplaintStatus(item.id, nextStatus, adminKey);
      setComplaints((prev) =>
        prev.map((c) => (c.id === item.id ? { ...c, status: updated.status } : c))
      );
      showNotice(`${item.tracking_code} marked as "${updated.status}".`);
    } catch (err) {
      if (err.status === 401) handleLock();
      showNotice(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleVisibility(item) {
    if (busyId === item.id) return;
    const nextHidden = !item.is_hidden;
    setBusyId(item.id);
    try {
      const updated = await updateComplaintVisibility(item.id, nextHidden, adminKey);
      setComplaints((prev) =>
        prev.map((c) =>
          c.id === item.id
            ? { ...c, is_hidden: updated.is_hidden, flag_count: updated.flag_count }
            : c
        )
      );
      showNotice(
        updated.is_hidden
          ? `${item.tracking_code} hidden from the public feed.`
          : `${item.tracking_code} restored to the public feed (flags reset).`
      );
    } catch (err) {
      if (err.status === 401) handleLock();
      showNotice(err.message);
    } finally {
      setBusyId(null);
    }
  }

  const stats = useMemo(() => {
    return {
      total: complaints.length,
      submitted: complaints.filter((c) => !c.is_hidden && c.status === "Submitted").length,
      active: complaints.filter(
        (c) => !c.is_hidden && (c.status === "Seen" || c.status === "In Progress")
      ).length,
      resolved: complaints.filter((c) => !c.is_hidden && c.status === "Resolved").length,
      flaggedOrHidden: complaints.filter((c) => c.is_hidden || c.flag_count > 0).length,
    };
  }, [complaints]);

  const filteredComplaints = useMemo(() => {
    const q = search.trim().toLowerCase();
    return complaints.filter((c) => {
      if (viewFilter === "visible" && c.is_hidden) return false;
      if (viewFilter === "moderation" && !c.is_hidden && c.flag_count === 0) return false;
      if (statusFilter && c.status !== statusFilter) return false;
      if (q) {
        return [c.tracking_code, c.description, c.ward_name, c.department_name, c.category]
          .filter(Boolean)
          .some((field) => field.toLowerCase().includes(q));
      }
      return true;
    });
  }, [complaints, viewFilter, statusFilter, search]);

  if (!unlocked) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-blue-600/20 border border-blue-500/30">
                <Lock className="w-5 h-5 text-blue-400" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-white">Moderator Panel</h1>
                <p className="text-xs text-slate-400">Civic Shield • Protected Access</p>
              </div>
            </div>
            <Link
              href="/"
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Public Site
            </Link>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Admin Secret Key
              </label>
              <div className="relative">
                <input
                  type={showKey ? "text" : "password"}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="Enter ADMIN_SECRET from backend/.env"
                  required
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-3.5 pr-10 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  aria-label="Toggle key visibility"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {authError && (
              <p className="text-xs text-red-400 bg-red-950/40 border border-red-500/30 rounded-lg px-3 py-2">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold text-sm"
            >
              {loading ? "Verifying..." : "Unlock Moderator Panel"}
            </button>
          </form>

          <p className="text-xs text-slate-500">
            Session stays unlocked only in this browser tab and clears automatically when closed.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-950/90 sticky top-0 z-10 backdrop-blur">
        <div className="max-w-5xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-500/30">
              <Shield className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">
                Civic Shield Moderator
              </h1>
              <p className="text-xs text-slate-400">Status Triage & Community Flag Review</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-200"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Public Feed
            </Link>
            <button
              onClick={() => loadDashboard(adminKey)}
              className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-200"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
            <button
              onClick={handleLock}
              className="flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg bg-red-950/50 border border-red-500/30 hover:bg-red-900/50 text-red-300"
            >
              <LogOut className="w-3.5 h-3.5" /> Lock Panel
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-5">
        {/* Stats Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <p className="text-xs text-slate-400">Total Reports</p>
            <p className="text-2xl font-bold text-white mt-1">{stats.total}</p>
          </div>
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3">
            <p className="text-xs text-amber-300">New (Submitted)</p>
            <p className="text-2xl font-bold text-amber-200 mt-1">{stats.submitted}</p>
          </div>
          <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 p-3">
            <p className="text-xs text-sky-300">Seen / In Progress</p>
            <p className="text-2xl font-bold text-sky-200 mt-1">{stats.active}</p>
          </div>
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3">
            <p className="text-xs text-emerald-300">Resolved</p>
            <p className="text-2xl font-bold text-emerald-200 mt-1">{stats.resolved}</p>
          </div>
          <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-3 col-span-2 sm:col-span-1">
            <p className="text-xs text-red-300">Flagged / Hidden</p>
            <p className="text-2xl font-bold text-red-200 mt-1">{stats.flaggedOrHidden}</p>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap gap-2 items-center bg-slate-900/70 border border-slate-800 p-3 rounded-xl">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by tracking code, ward, or description..."
              className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <select
            value={viewFilter}
            onChange={(e) => setViewFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white"
          >
            <option value="all">All Reports</option>
            <option value="visible">Public Only</option>
            <option value="moderation">Flagged or Hidden</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-white"
          >
            <option value="">All Statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {notice && (
          <p className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-500/30 rounded-xl px-3 py-2">
            {notice}
          </p>
        )}

        {/* Reports List */}
        {loading ? (
          <p className="text-center text-slate-400 py-10">Loading reports...</p>
        ) : filteredComplaints.length === 0 ? (
          <p className="text-center text-slate-400 py-10 border border-dashed border-slate-800 rounded-2xl">
            No reports match your current filter.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredComplaints.map((item) => {
              const isBusy = busyId === item.id;
              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border p-4 flex flex-col md:flex-row gap-4 ${
                    item.is_hidden
                      ? "border-red-500/40 bg-red-950/15"
                      : "border-slate-800 bg-slate-900/70"
                  }`}
                >
                  <img
                    src={item.image_url}
                    alt={item.category}
                    className="w-full md:w-44 h-36 object-cover rounded-xl bg-slate-950 shrink-0"
                  />

                  <div className="flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-blue-300">
                          {item.tracking_code}
                        </span>
                        <span
                          className={`text-xs px-2.5 py-0.5 rounded-full border ${
                            STATUS_STYLES[item.status] || "bg-slate-800 text-slate-300"
                          }`}
                        >
                          {item.status}
                        </span>
                        {item.is_hidden && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/40">
                            Hidden
                          </span>
                        )}
                      </div>

                      <span className="text-xs text-slate-500">
                        {new Date(item.created_at).toLocaleString("en-IN")}
                      </span>
                    </div>

                    <p className="text-sm text-slate-100">{item.description}</p>

                    <div className="flex flex-wrap gap-2 text-xs text-slate-400">
                      <span className="flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-md">
                        <MapPin className="w-3.5 h-3.5 text-blue-400" />
                        {item.ward_name}
                      </span>
                      <span className="flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-md">
                        <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                        {item.department_name}
                      </span>
                      <span className="flex items-center gap-1 bg-slate-950 px-2 py-1 rounded-md text-blue-300">
                        <ThumbsUp className="w-3.5 h-3.5" />
                        {item.upvotes} verified
                      </span>
                      <span
                        className={`flex items-center gap-1 px-2 py-1 rounded-md ${
                          item.flag_count > 0
                            ? "bg-red-950/60 text-red-300 border border-red-500/30"
                            : "bg-slate-950 text-slate-400"
                        }`}
                      >
                        <Flag className="w-3.5 h-3.5" />
                        {item.flag_count} {item.flag_count === 1 ? "flag" : "flags"}
                      </span>
                    </div>

                    {/* Moderator Controls */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
                      <label className="text-xs text-slate-400">Update Status:</label>
                      <select
                        value={item.status}
                        disabled={isBusy}
                        onChange={(e) => handleStatusChange(item, e.target.value)}
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-blue-500 disabled:opacity-50"
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>

                      <button
                        onClick={() => handleToggleVisibility(item)}
                        disabled={isBusy}
                        className={`ml-auto flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition disabled:opacity-50 ${
                          item.is_hidden
                            ? "bg-emerald-600/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-600/30"
                            : "bg-red-950/40 text-red-300 border-red-500/30 hover:bg-red-900/50"
                        }`}
                      >
                        {item.is_hidden ? (
                          <>
                            <Eye className="w-3.5 h-3.5" /> Restore & Clear Flags
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5" /> Hide from Public
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}