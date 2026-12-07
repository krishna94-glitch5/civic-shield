"use client";

import { useEffect, useState } from "react";
import {
  X,
  Star,
  CheckCircle2,
  AlertCircle,
  Wrench,
  BadgeCheck,
  Loader2,
  MessageSquare,
} from "lucide-react";
import { fetchReviews, submitReview } from "@/lib/api";

const VERDICT_OPTIONS = [
  {
    id: "fixed",
    label: "Actually Fixed",
    icon: CheckCircle2,
    activeClass: "bg-emerald-600 text-white border-emerald-600 shadow-sm",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  {
    id: "partially_fixed",
    label: "Partially Fixed",
    icon: Wrench,
    activeClass: "bg-amber-500 text-white border-amber-500 shadow-sm",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
  {
    id: "still_broken",
    label: "Still Broken",
    icon: AlertCircle,
    activeClass: "bg-red-600 text-white border-red-600 shadow-sm",
    badgeClass: "bg-red-50 text-red-700 border-red-200",
  },
];

export default function ReviewModal({
  complaint,
  user,
  onClose,
  onRequireAuth,
  onReviewSaved,
}) {
  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [verdict, setVerdict] = useState("fixed");
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [hasExisting, setHasExisting] = useState(false);

  useEffect(() => {
    if (!complaint) return;
    setLoading(true);
    setError("");
    fetchReviews(complaint.id)
      .then((data) => {
        setReviews(data.reviews || []);
        setSummary(data.summary || null);
        const mine = (data.reviews || []).find((r) => r.is_mine);
        if (mine) {
          setVerdict(mine.verdict);
          setRating(mine.rating);
          setComment(mine.comment);
          setHasExisting(true);
        } else {
          setVerdict(complaint.status === "Resolved" ? "fixed" : "still_broken");
          setRating(complaint.status === "Resolved" ? 5 : 2);
          setComment("");
          setHasExisting(false);
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [complaint, user]);

  if (!complaint) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!user) {
      onRequireAuth?.("Sign in to post a verified citizen ground-check review.");
      return;
    }

    setError("");
    setSaving(true);
    try {
      const data = await submitReview(complaint.id, { verdict, rating, comment });
      setReviews((prev) => {
        const withoutMine = prev.filter((r) => !r.is_mine);
        return [data.review, ...withoutMine];
      });
      setHasExisting(true);
      onReviewSaved?.(complaint.id, data.summary);
      // Reload full breakdown counts
      const refreshed = await fetchReviews(complaint.id);
      setSummary(refreshed.summary);
      setReviews(refreshed.reviews || []);
    } catch (err) {
      if (err.status === 401) {
        onRequireAuth?.("Your session expired. Sign in to post your review.");
      } else {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-in w-full max-w-xl max-h-[88vh] flex flex-col rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">
                {complaint.tracking_code}
              </span>
              <span className="text-xs font-semibold text-slate-500">
                {complaint.ward_name} • Official Status: {complaint.status}
              </span>
            </div>
            <h3 className="text-base font-extrabold text-slate-900 mt-1.5">
              Verified Citizen Ground Checks
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Ground-Truth Summary Strip */}
          {summary && summary.review_count > 0 && (
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200/70 p-2.5">
                <p className="text-lg font-extrabold text-emerald-700">{summary.fixed_count}</p>
                <p className="text-[11px] font-semibold text-emerald-800">Confirmed Fixed</p>
              </div>
              <div className="rounded-2xl bg-amber-50 border border-amber-200/70 p-2.5">
                <p className="text-lg font-extrabold text-amber-700">
                  {summary.partially_fixed_count}
                </p>
                <p className="text-[11px] font-semibold text-amber-800">Partially Fixed</p>
              </div>
              <div className="rounded-2xl bg-red-50 border border-red-200/70 p-2.5">
                <p className="text-lg font-extrabold text-red-700">
                  {summary.still_broken_count}
                </p>
                <p className="text-[11px] font-semibold text-red-800">Still Broken</p>
              </div>
            </div>
          )}

          {/* Review Composer */}
          {user ? (
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">
                  {hasExisting ? "Update Your Ground Check" : "Visited this spot? Leave a Ground Check"}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  {user.user_metadata?.display_name ||
                    user.user_metadata?.full_name ||
                    user.user_metadata?.name ||
                    user.email?.split("@")[0]}
                </span>
              </div>

              {/* Outcome Verdict Buttons */}
              <div className="grid grid-cols-3 gap-2">
                {VERDICT_OPTIONS.map(({ id, label, icon: Icon, activeClass }) => {
                  const selected = verdict === id;
                  return (
                    <button
                      type="button"
                      key={id}
                      onClick={() => setVerdict(id)}
                      className={`flex flex-col items-center justify-center gap-1 py-2 px-2 rounded-xl border text-[11px] font-bold transition active:scale-95 ${
                        selected
                          ? activeClass
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* Star Rating */}
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">Resolution Quality</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      type="button"
                      key={n}
                      onClick={() => setRating(n)}
                      className="p-0.5 transition hover:scale-110 active:scale-95"
                    >
                      <Star
                        className={`w-5 h-5 ${
                          n <= rating
                            ? "text-amber-400 fill-amber-400"
                            : "text-slate-300"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={2}
                required
                minLength={5}
                maxLength={500}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Share what you saw on the ground (e.g., 'Passed by today — pothole is properly tarred now!')"
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />

              {error && (
                <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm flex items-center justify-center gap-2 transition active:scale-[0.98]"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {hasExisting ? "Update Verified Review" : "Post Verified Ground Check"}
              </button>
            </form>
          ) : (
            <div className="rounded-2xl bg-blue-50/80 border border-blue-200 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-slate-900">Have you seen this location?</p>
                <p className="text-xs text-slate-600">
                  Sign in as a verified citizen to confirm whether this issue actually got fixed.
                </p>
              </div>
              <button
                onClick={() =>
                  onRequireAuth?.("Sign in to confirm if this civic issue actually got fixed.")
                }
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition active:scale-95"
              >
                Sign In to Review
              </button>
            </div>
          )}

          {/* Existing Reviews Feed */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Citizen Reports ({reviews.length})
            </h4>

            {loading ? (
              <div className="space-y-2.5">
                <div className="h-20 rounded-2xl skeleton-shimmer" />
                <div className="h-20 rounded-2xl skeleton-shimmer" />
              </div>
            ) : reviews.length === 0 ? (
              <div className="text-center py-8 px-4 rounded-2xl border border-dashed border-slate-200 text-slate-400 space-y-1">
                <MessageSquare className="w-6 h-6 mx-auto text-slate-300" />
                <p className="text-xs font-semibold text-slate-600">No ground checks yet</p>
                <p className="text-[11px]">Be the first verified resident to confirm the status.</p>
              </div>
            ) : (
              reviews.map((rev) => {
                const meta =
                  VERDICT_OPTIONS.find((v) => v.id === rev.verdict) || VERDICT_OPTIONS[0];
                const VerdictIcon = meta.icon;
                return (
                  <div
                    key={rev.id}
                    className={`rounded-2xl border p-3.5 space-y-2 ${
                      rev.is_mine
                        ? "border-blue-200 bg-blue-50/30"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <BadgeCheck className="w-4 h-4 text-blue-600 shrink-0" />
                        <span className="text-xs font-bold text-slate-900">{rev.author_name}</span>
                        {rev.is_mine && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">
                            You
                          </span>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border ${meta.badgeClass}`}
                      >
                        <VerdictIcon className="w-3 h-3" />
                        {meta.label}
                      </span>
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed">{rev.comment}</p>

                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={`w-3 h-3 ${
                              n <= rev.rating
                                ? "text-amber-400 fill-amber-400"
                                : "text-slate-200"
                            }`}
                          />
                        ))}
                      </div>
                      <span>{new Date(rev.updated_at).toLocaleDateString("en-IN")}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}