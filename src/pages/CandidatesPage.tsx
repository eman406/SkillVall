import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Search, ArrowRight } from "lucide-react";
import { apiRequest } from "../lib/api.ts";
import { StatusBadge } from "../components/StatusBadge.tsx";
import type { CandidateRow } from "../lib/types.ts";

export function CandidatesPage() {
  const [rows, setRows] = useState<CandidateRow[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest<{ candidates: CandidateRow[] }>("/api/candidates")
      .then((res) => setRows(res.candidates))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const filtered = rows.filter((r) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      r.fullName.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      r.interviewTitle.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-brand-slate tracking-tight">
            Candidates
          </h1>
          <p className="text-sm text-brand-muted mt-1">
            All registered candidates across your published assessments.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-brand-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email, or role..."
            className="w-full pl-9 pr-3.5 py-2 rounded-lg bg-white border border-brand-sage text-sm text-brand-ink focus:outline-none focus:ring-2 focus:ring-brand-eucalyptus/40"
          />
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-brand-terracotta/10 border border-brand-terracotta/30 text-sm text-brand-terracotta">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-brand-sage/50 rounded-xl p-4 space-y-3">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-12 bg-brand-ivory/80 rounded-lg animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-brand-sage/60 rounded-xl p-10 text-center text-sm text-brand-muted">
          No candidate sessions found. Share a published interview link to
          invite candidates.
        </div>
      ) : (
        <div className="bg-white border border-brand-sage/60 rounded-xl overflow-hidden">
          {/* Mobile stacked view */}
          <div className="md:hidden divide-y divide-brand-pale">
            {filtered.map((row) => (
              <div key={row.sessionId} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-brand-ink truncate">
                      {row.fullName}
                    </div>
                    <div className="text-xs text-brand-muted truncate">
                      {row.email}
                    </div>
                    <div className="text-xs text-brand-slate mt-1 truncate">
                      {row.interviewTitle}
                    </div>
                  </div>
                  <StatusBadge value={row.decisionStatus} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-brand-pale text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-brand-muted tabular-nums">
                    <StatusBadge value={row.sessionStatus} />
                    <span className="font-mono font-semibold text-brand-slate">
                      {row.overallScore !== null
                        ? `${row.overallScore}/100`
                        : "Score: —"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      {row.integritySignalCount} signals
                    </span>
                  </div>
                  <Link
                    to={`/reports/${row.sessionId}`}
                    className="inline-flex items-center gap-1 font-medium text-brand-slate hover:text-brand-eucalyptus whitespace-nowrap"
                  >
                    Open Report <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>

          {/* Tablet / Desktop table view */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-brand-pale bg-brand-ivory/60 text-xs font-semibold text-brand-slate">
                  <th className="py-3 px-4">Candidate</th>
                  <th className="py-3 px-4">Interview</th>
                  <th className="py-3 px-4">Session Status</th>
                  <th className="py-3 px-4 text-right">Score</th>
                  <th className="py-3 px-4 text-right">Signals</th>
                  <th className="py-3 px-4">Decision</th>
                  <th className="py-3 px-4 text-right">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-pale text-sm">
                {filtered.map((row) => (
                  <tr key={row.sessionId} className="hover:bg-brand-ivory/40">
                    <td className="py-3 px-4">
                      <div className="font-medium text-brand-ink">
                        {row.fullName}
                      </div>
                      <div className="text-xs text-brand-muted">{row.email}</div>
                    </td>
                    <td className="py-3 px-4 text-brand-ink">
                      {row.interviewTitle}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge value={row.sessionStatus} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-brand-slate font-semibold">
                      {row.overallScore !== null
                        ? `${row.overallScore}/100`
                        : "—"}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-brand-muted">
                      {row.integritySignalCount}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge value={row.decisionStatus} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        to={`/reports/${row.sessionId}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-brand-slate hover:text-brand-eucalyptus whitespace-nowrap"
                      >
                        Open <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
