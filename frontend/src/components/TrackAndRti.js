"use client";

import { useEffect, useState } from "react";
import { Search, FileText, Copy, Check } from "lucide-react";
import { trackComplaint } from "@/lib/api";

const STEPS = ["Submitted", "Seen", "In Progress", "Resolved"];

export default function TrackAndRti({ initialRequest }) {
  const [code, setCode] = useState("");
  const [complaint, setComplaint] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showRti, setShowRti] = useState(false);
  const [copied, setCopied] = useState(false);

  async function runLookup(targetCode, openRtiAfter = false) {
    const cleaned = targetCode.trim();
    if (!cleaned) return;
    setError("");
    setShowRti(false);
    setLoading(true);
    try {
      const data = await trackComplaint(cleaned);
      setComplaint(data.complaint);
      if (openRtiAfter) setShowRti(true);
    } catch (err) {
      setComplaint(null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialRequest?.code) {
      setCode(initialRequest.code);
      runLookup(initialRequest.code, Boolean(initialRequest.openRti));
    }
  }, [initialRequest]);

  function handleLookup(e) {
    e.preventDefault();
    runLookup(code, false);
  }

  function buildRtiDraft(c) {
    const reportedDate = new Date(c.created_at).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

    return `APPLICATION UNDER THE RIGHT TO INFORMATION ACT, 2005

To,
The Public Information Officer (PIO),
${c.department_name},
Bengaluru, Karnataka.

Subject: Request for Action Taken Report on Civic Issue (${c.tracking_code}) in ${c.ward_name}

Respected Sir/Madam,

Under Section 6(1) of the Right to Information Act, 2005, I request the following information regarding a public infrastructure issue documented on ${reportedDate}:

- Civic Shield Reference: ${c.tracking_code}
- Ward / Locality: ${c.ward_name}, Bengaluru
- GPS Coordinates: ${c.latitude}, ${c.longitude}
- Category: ${c.category}
- Reported Issue: ${c.description}
- Public Photo Evidence: ${c.image_url}

Information Requested:
1. Daily progress and action taken report on the above-mentioned location since ${reportedDate}.
2. Name and designation of the ward engineer / official responsible for resolving this issue.
3. Sanctioned budget and scheduled completion date for repair/remediation work at these coordinates.

Note: Please furnish the requested information within 30 days as mandated under Section 7(1) of the RTI Act, 2005.

Applicant Name: [Enter Name when filing on rtionline.karnataka.gov.in]
Address / Contact: [Enter Address when filing]
Date: ${new Date().toLocaleDateString("en-IN")}`;
  }

  function copyRti() {
    navigator.clipboard.writeText(buildRtiDraft(complaint));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const currentIdx = complaint ? STEPS.indexOf(complaint.status) : -1;

  return (
    <div className="space-y-5">
      <form onSubmit={handleLookup} className="flex gap-2">
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Enter tracking code (e.g. CS-0446-B466)"
          required
          className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-blue-500"
        />
        <button
          type="submit"
          disabled={loading}
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium flex items-center gap-2"
        >
          <Search className="w-4 h-4" />
          {loading ? "Searching..." : "Track"}
        </button>
      </form>

      {error && (
        <p className="text-sm text-red-400 bg-red-950/40 border border-red-500/30 rounded-xl p-3">
          {error}
        </p>
      )}

      {complaint && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 space-y-5">
          <div className="flex flex-wrap justify-between items-start gap-4">
            <div>
              <p className="text-xs font-mono text-blue-400">{complaint.tracking_code}</p>
              <h3 className="text-lg font-semibold text-white mt-1">
                {complaint.category} — {complaint.ward_name}
              </h3>
              <p className="text-sm text-slate-400">{complaint.department_name}</p>
            </div>
            <button
              type="button"
              onClick={() => setShowRti((v) => !v)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30 text-sm font-medium"
            >
              <FileText className="w-4 h-4" />
              {showRti ? "Hide RTI Draft" : "Generate RTI Draft"}
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {STEPS.map((step, i) => (
              <div
                key={step}
                className={`p-2.5 rounded-lg text-center text-xs font-medium border ${
                  i <= currentIdx
                    ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-300"
                    : "bg-slate-950 border-slate-800 text-slate-500"
                }`}
              >
                {step}
              </div>
            ))}
          </div>

          <p className="text-sm text-slate-200">{complaint.description}</p>
          <img
            src={complaint.image_url}
            alt={complaint.category}
            className="w-full max-h-64 object-cover rounded-xl border border-slate-800"
          />

          {showRti && (
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-amber-300">
                  Ready for Karnataka RTI Online (rtionline.karnataka.gov.in)
                </span>
                <button
                  type="button"
                  onClick={copyRti}
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? "Copied Draft" : "Copy Draft"}
                </button>
              </div>
              <pre className="whitespace-pre-wrap text-xs bg-slate-950 border border-slate-800 rounded-xl p-4 text-slate-300 font-mono">
                {buildRtiDraft(complaint)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}