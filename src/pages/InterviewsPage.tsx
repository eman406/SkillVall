import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Copy, Check, ExternalLink, Edit3 } from "lucide-react";
import { apiRequest } from "../lib/api.ts";
import { StatusBadge } from "../components/StatusBadge.tsx";
import type { Interview } from "../lib/types.ts";

export function InterviewsPage() {
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  async function load() {
    setLoading(true);
    try {
      const data = await apiRequest<{ interviews: Interview[] }>(
        "/api/interviews"
      );
      setInterviews(data.interviews);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function copyLink(iv: Interview) {
    const url = `${window.location.origin}/i/${iv.uniqueCode}`;
    navigator.clipboard.writeText(url);
    setCopiedId(iv.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function changeStatus(
    id: number,
    status: "draft" | "published" | "completed"
  ) {
    await apiRequest(`/api/interviews/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await load();
  }

  const filtered =
    filter === "all"
      ? interviews
      : interviews.filter((i) => i.status === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-brand-slate tracking-tight">
            Interviews
          </h1>
          <p className="text-sm text-brand-muted mt-1">
            Create, customize, publish, and manage written interviews.
          </p>
        </div>
        <Link
          to="/interviews/new"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-brand-slate text-white font-medium text-sm hover:bg-brand-slate/90 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          New Interview
        </Link>
      </div>

      {/* Segmented Filter Control */}
      <div className="inline-flex items-center gap-1 p-1 bg-brand-pale/50 border border-brand-sage/60 rounded-lg">
        {["all", "draft", "published", "completed"].map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
              filter === tab
                ? "bg-white text-brand-slate shadow-sm"
                : "text-brand-muted hover:text-brand-slate"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-brand-muted">
          Loading interviews...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-brand-sage/60 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-brand-muted">
            No interviews match the selected filter.
          </p>
          <Link
            to="/interviews/new"
            className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-brand-pale/70 text-brand-slate border border-brand-sage text-sm font-medium hover:bg-brand-pale transition-colors"
          >
            Create an Interview
          </Link>
        </div>
      ) : (
        <div className="bg-white border border-brand-sage/60 rounded-xl divide-y divide-brand-pale">
          {filtered.map((iv) => (
            <div
              key={iv.id}
              className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    to={`/interviews/${iv.id}`}
                    className="text-base font-semibold text-brand-slate hover:underline"
                  >
                    {iv.title}
                  </Link>
                  <StatusBadge value={iv.status} />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-brand-muted tabular-nums">
                  <span className="capitalize">{iv.experienceLevel} level</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {iv.actualQuestionCount ?? iv.questionCount} questions
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{iv.durationMinutes} min</span>
                  <span aria-hidden="true">·</span>
                  <span>{iv.candidateCount ?? 0} candidates</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-brand-slate">
                    Code: {iv.uniqueCode}
                  </span>
                </div>
                <p className="text-xs text-brand-eucalyptus pt-0.5">
                  {iv.requiredSkills.join(" · ")}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {iv.status === "published" && (
                  <>
                    <button
                      type="button"
                      onClick={() => copyLink(iv)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-brand-pale/70 text-brand-slate border border-brand-sage text-xs font-medium hover:bg-brand-pale transition-colors whitespace-nowrap"
                    >
                      {copiedId === iv.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-brand-eucalyptus" />
                          Copied Link
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy Invite Link
                        </>
                      )}
                    </button>
                    <a
                      href={`/i/${iv.uniqueCode}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-brand-pale/70 text-brand-slate border border-brand-sage text-xs font-medium hover:bg-brand-pale transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Preview
                    </a>
                    <button
                      type="button"
                      onClick={() => changeStatus(iv.id, "completed")}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-brand-pale/70 text-brand-slate border border-brand-sage text-xs font-medium hover:bg-brand-pale transition-colors whitespace-nowrap"
                    >
                      Mark Completed
                    </button>
                  </>
                )}

                <Link
                  to={`/interviews/${iv.id}`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-brand-slate text-white text-xs font-medium hover:bg-brand-slate/90 transition-colors whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Manage
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
