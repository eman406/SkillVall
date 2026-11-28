import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { apiRequest } from "../lib/api.ts";
import { StatusBadge } from "../components/StatusBadge.tsx";
import type { CandidateRow } from "../lib/types.ts";

export function ReportsListPage() {
  const [rows, setRows] = useState<CandidateRow[]>([]);
  const [decisionFilter, setDecisionFilter] = useState("all");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ candidates: CandidateRow[] }>("/api/candidates")
      .then((res) =>
        setRows(
          res.candidates.filter(
            (c) =>
              c.sessionStatus === "submitted" ||
              c.sessionStatus === "evaluated"
          )
        )
      )
      .finally(() => setLoading(false));
  }, []);

  const filtered =
    decisionFilter === "all"
      ? rows
      : rows.filter((r) => r.decisionStatus === decisionFilter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-brand-slate tracking-tight">
          Assessment Reports
        </h1>
        <p className="text-sm text-brand-muted mt-1">
          Review competency evaluations, written answers, integrity timelines,
          and make hiring decisions.
        </p>
      </div>

      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-brand-pale/50 border border-brand-sage/60 rounded-lg">
        {[
          { key: "all", label: "All Submitted" },
          { key: "under_review", label: "Under Review" },
          { key: "shortlisted", label: "Shortlisted" },
          { key: "selected", label: "Selected" },
          { key: "rejected", label: "Rejected" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setDecisionFilter(tab.key)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              decisionFilter === tab.key
                ? "bg-white text-brand-slate shadow-sm"
                : "text-brand-muted hover:text-brand-slate"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-brand-muted">
          Loading assessment reports...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-brand-sage/60 rounded-xl p-10 text-center text-sm text-brand-muted">
          No completed candidate assessments match this filter yet.
        </div>
      ) : (
        <div className="bg-white border border-brand-sage/60 rounded-xl divide-y divide-brand-pale">
          {filtered.map((row) => (
            <div
              key={row.sessionId}
              className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-base font-semibold text-brand-slate">
                    {row.fullName}
                  </span>
                  <StatusBadge value={row.decisionStatus} />
                  {row.evaluationMode === "demo_mode" && (
                    <span className="text-xs font-mono text-brand-stone">
                      Demo Mode Evaluation
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-brand-muted tabular-nums">
                  <span>{row.interviewTitle}</span>
                  <span aria-hidden="true">·</span>
                  <span>{row.email}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Submitted{" "}
                    {row.submittedAt
                      ? new Date(row.submittedAt).toLocaleString()
                      : "Pending"}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-6 shrink-0">
                <div className="text-right">
                  <div className="text-xs text-brand-muted">Overall Score</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-brand-slate">
                    {row.overallScore !== null
                      ? `${row.overallScore}/100`
                      : "Pending"}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-brand-muted">Signals</div>
                  <div className="text-lg font-semibold font-mono tabular-nums text-brand-ink">
                    {row.integritySignalCount}
                  </div>
                </div>
                <Link
                  to={`/reports/${row.sessionId}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-slate text-white text-xs font-medium hover:bg-brand-slate/90 transition-colors whitespace-nowrap"
                >
                  Full Report <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
