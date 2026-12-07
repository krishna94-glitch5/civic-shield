"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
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
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Ban,
  ShieldCheck,
} from "lucide-react";
import {
  fetchAdminComplaints,
  updateComplaintStatus,
  updateComplaintVisibility,
  deleteComplaint,
  blockReporter,
  unblockReporter,
} from "@/lib/api";

const STATUSES = ["Submitted", "Seen", "In Progress", "Resolved"];

const STATUS_STYLES = {
  Submitted: "bg-amber-50 text-amber-700 border-amber-200",
  Seen: "bg-sky-50 text-sky-700 border-sky-200",
  "In Progress": "bg-purple-50 text-purple-700 border-purple-200",
  Resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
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
  const [toast, setToast] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const [viewFilter, setViewFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");

  function showToast(text, tone = "success") {
    setToast({ text, tone, id: Date.now() });
  }

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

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
    if (saved) loadDashboard(saved);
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
      showToast(`${item.tracking_code} updated to "${updated.status}".`, "success");
    } catch (err) {
      if (err.status === 401) handleLock();
      showToast(err.message, "warn");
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
      showToast(
        updated.is_hidden
          ? `${item.tracking_code} hidden from the public feed.`
          : `${item.tracking_code} restored to public feed (flags cleared).`,
        updated.is_hidden ? "warn" : "success"
      );
    } catch (err) {
      if (err.status === 401) handleLock();
      showToast(err.message, "warn");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item) {
    if (busyId === item.id) return;
    const confirmed = window.confirm(
      `Permanently delete ${item.tracking_code}?\n\nThis removes the report, photo, verifications, and citizen reviews permanently and cannot be undone.`
    );
    if (!confirmed) return;

    setBusyId(item.id);
    try {
      await deleteComplaint(item.id, adminKey);
      setComplaints((prev) => prev.filter((c) => c.id !== item.id));
      showToast(`${item.tracking_code} permanently removed from the site.`, "warn");
    } catch (err) {
      if (err.status === 401) handleLock();
      showToast(err.message, "warn");
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleBlockReporter(item) {
    if (busyId === item.id) return;

    if (!item.is_reporter_blocked) {
      const confirmed = window.confirm(
        `Block the reporter of ${item.tracking_code}?\n\nThis will hide this report and block their network from submitting new spam reports.`
      );
      if (!confirmed) return;
    }

    setBusyId(item.id);
    try {
      if (item.is_reporter_blocked) {
        await unblockReporter(item.id, adminKey);
        setComplaints((prev) =>
          prev.map((c) => (c.id === item.id ? { ...c, is_reporter_blocked: false } : c))
        );
        showToast(`Reporter for ${item.tracking_code} unblocked.`, "success");
      } else {
        await blockReporter(item.id, "Spam or unrelated photo", adminKey);
        setComplaints((prev) =>
          prev.map((c) =>
            c.id === item.id ? { ...c, is_reporter_blocked: true, is_hidden: true } : c
          )
        );
        showToast(`Reporter blocked and ${item.tracking_code} hidden.`, "warn");
      }
    } catch (err) {
      if (err.status === 401) handleLock();
      showToast(err.message, "warn");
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
      flaggedOrHidden: complaints.filter(
        (c) => c.is_hidden || c.flag_count > 0 || c.is_reporter_blocked
      ).length,
    };
  }, [complaints]);

  const filteredComplaints = useMemo(() => {
    const q = search.trim().toLowerCase();
    return complaints.filter((c) => {
      if (viewFilter === "visible" && c.is_hidden) return false;
      if (
        viewFilter === "moderation" &&
        !c.is_hidden &&
        c.flag_count === 0 &&
        !c.is_reporter_blocked
      ) {
        return false;
      }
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
      <div className="min-h-screen bg-slate-50 bg-civic-grid text-slate-900 flex items-center justify-center p-4">
        <div className="animate-modal-in w-full max-w-md rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-900/5 p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-blue-50 border border-blue-100 p-1.5 flex items-center justify-center">
                <img
                  src="/icon.png"
                  alt="Civic Shield"
                  className="w-full h-full object-contain rounded-lg"
                />
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-slate-900">Moderator Panel</h1>
                <p className="text-xs font-medium text-slate-500">Civic Shield • Protected Access</p>
              </div>
            </div>
            <Link
              href="/"
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Public Site
            </Link>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Admin Secret Key
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showKey ? "text" : "password"}
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="Enter ADMIN_SECRET from backend/.env"
                  required
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-10 py-2.5 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {authError && (
              <p className="text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-sm shadow-md shadow-blue-600/25 transition active:scale-[0.98]"
            >
              {loading ? "Verifying..." : "Unlock Moderator Panel"}
            </button>
          </form>

          <p className="text-[11px] text-slate-400 text-center">
            Session stays unlocked only in this browser tab and clears when closed.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-12">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 p-1 flex items-center justify-center">
              <img
                src="/icon.png"
                alt="Civic Shield"
                className="w-full h-full object-contain rounded-lg"
              />
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-slate-900">
                Civic Shield Moderator
              </h1>
              <p className="text-[11px] font-medium text-slate-500">
                Status Triage, Spam Blocking &amp; Removal
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Public Feed
            </Link>
            <button
              onClick={() => loadDashboard(adminKey)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 transition active:scale-95"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
            </button>
            <button
              onClick={handleLock}
              className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-red-50 border border-red-200 hover:bg-red-100 text-red-600 transition active:scale-95"
            >
              <LogOut className="w-3.5 h-3.5" /> Lock
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-5 animate-fade-up">
        {/* Stats Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs font-semibold text-slate-500">Total Reports</p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1">{stats.total}</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
            <p className="text-xs font-semibold text-amber-700">New (Submitted)</p>
            <p className="text-2xl font-extrabold text-amber-900 mt-1">{stats.submitted}</p>
          </div>
          <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-4">
            <p className="text-xs font-semibold text-sky-700">Seen / Active</p>
            <p className="text-2xl font-extrabold text-sky-900 mt-1">{stats.active}</p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
            <p className="text-xs font-semibold text-emerald-700">Resolved</p>
            <p className="text-2xl font-extrabold text-emerald-900 mt-1">{stats.resolved}</p>
          </div>
          <div className="rounded-2xl border border-red-200 bg-red-50/50 p-4 col-span-2 sm:col-span-1">
            <p className="text-xs font-semibold text-red-700">Flagged / Blocked</p>
            <p className="text-2xl font-extrabold text-red-900 mt-1">{stats.flaggedOrHidden}</p>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap gap-2.5 items-center bg-white border border-slate-200 p-3.5 rounded-2xl shadow-xs">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tracking code, ward, or description..."
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-3 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <select
            value={viewFilter}
            onChange={(e) => setViewFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="all">All Reports</option>
            <option value="visible">Public Only</option>
            <option value="moderation">Flagged, Hidden or Blocked</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <option value="">All Statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {/* Reports List */}
        {loading ? (
          <div className="space-y-3">
            <div className="h-36 rounded-2xl skeleton-shimmer" />
            <div className="h-36 rounded-2xl skeleton-shimmer" />
          </div>
        ) : filteredComplaints.length === 0 ? (
          <p className="text-center text-slate-500 py-12 bg-white border border-dashed border-slate-300 rounded-3xl text-sm font-medium">
            No reports match your current filter.
          </p>
        ) : (
          <div className="space-y-3.5">
            {filteredComplaints.map((item) => {
              const isBusy = busyId === item.id;
              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border p-4 flex flex-col md:flex-row gap-4 shadow-xs transition hover:shadow-md ${
                    item.is_hidden
                      ? "border-red-200 bg-red-50/40"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <img
                    src={item.image_url}
                    alt={item.category}
                    className="w-full md:w-44 h-36 object-cover rounded-xl bg-slate-100 shrink-0"
                  />

                  <div className="flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md">
                          {item.tracking_code}
                        </span>
                        <span
                          className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                            STATUS_STYLES[item.status] || "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {item.status}
                        </span>
                        {item.is_hidden && (
                          <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200">
                            Hidden
                          </span>
                        )}
                        {item.is_reporter_blocked && (
                          <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-900 text-white">
                            Reporter Blocked
                          </span>
                        )}
                      </div>

                      <span className="text-xs font-medium text-slate-400">
                        {new Date(item.created_at).toLocaleString("en-IN")}
                      </span>
                    </div>

                    <p className="text-sm font-medium text-slate-800">{item.description}</p>

                    <div className="flex flex-wrap gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 bg-blue-50/80 text-blue-700 font-semibold px-2.5 py-1 rounded-lg">
                        <MapPin className="w-3.5 h-3.5" />
                        {item.ward_name}
                      </span>
                      <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 font-medium px-2.5 py-1 rounded-lg">
                        <Building2 className="w-3.5 h-3.5 text-slate-500" />
                        {item.department_name}
                      </span>
                      <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 font-semibold px-2.5 py-1 rounded-lg">
                        <ThumbsUp className="w-3.5 h-3.5 text-blue-600" />
                        {item.upvotes} verified
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold px-2.5 py-1 rounded-lg ${
                          item.flag_count > 0
                            ? "bg-red-100 text-red-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        <Flag className="w-3.5 h-3.5" />
                        {item.flag_count} {item.flag_count === 1 ? "flag" : "flags"}
                      </span>
                    </div>

                    {/* Controls */}
                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                      <label className="text-xs font-semibold text-slate-500">Status:</label>
                      <select
                        value={item.status}
                        disabled={isBusy}
                        onChange={(e) => handleStatusChange(item, e.target.value)}
                        className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500 disabled:opacity-50 cursor-pointer"
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>

                      <div className="ml-auto flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => handleToggleVisibility(item)}
                          disabled={isBusy}
                          className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl border transition active:scale-95 disabled:opacity-50 ${
                            item.is_hidden
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                              : "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                          }`}
                        >
                          {item.is_hidden ? (
                            <>
                              <Eye className="w-3.5 h-3.5" /> Restore
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5" /> Hide
                            </>
                          )}
                        </button>

                        {item.has_reporter_hash && (
                          <button
                            onClick={() => handleToggleBlockReporter(item)}
                            disabled={isBusy}
                            className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl border transition active:scale-95 disabled:opacity-50 ${
                              item.is_reporter_blocked
                                ? "bg-slate-900 text-white border-slate-900 hover:bg-slate-800"
                                : "bg-red-50 text-red-700 border-red-200 hover:bg-red-100"
                            }`}
                          >
                            {item.is_reporter_blocked ? (
                              <>
                                <ShieldCheck className="w-3.5 h-3.5" /> Unblock Reporter
                              </>
                            ) : (
                              <>
                                <Ban className="w-3.5 h-3.5" /> Block Reporter
                              </>
                            )}
                          </button>
                        )}

                        <button
                          onClick={() => handleDelete(item)}
                          disabled={isBusy}
                          className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white shadow-xs transition active:scale-95 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {toast && (
        <div key={toast.id} className="fixed bottom-6 right-4 z-40 animate-toast-in">
          <div
            className={`flex items-center gap-2 px-4 py-3 rounded-2xl shadow-xl text-xs font-bold text-white ${
              toast.tone === "warn" ? "bg-amber-500" : "bg-emerald-600"
            }`}
          >
            {toast.tone === "warn" ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}
    </div>
  );
}