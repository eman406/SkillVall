import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Plus,
  FileText,
  Globe,
  CheckCircle2,
  Users,
  ArrowRight,
} from "lucide-react";
import { apiRequest } from "../lib/api.ts";
import { StatusBadge } from "../components/StatusBadge.tsx";
import type { Interview } from "../lib/types.ts";

interface DashboardResponse {
  stats: {
    totalInterviews: number;
    publishedInterviews: number;
    completedInterviews: number;
    draftInterviews: number;
    totalCandidates: number;
    submittedCandidates: number;
  };
  recentActivity: Array<{
    id: number;
    candidateName: string;
    interviewTitle: string;
    status: string;
    timestamp: string;
  }>;
  recentInterviews: Interview[];
}

export function DashboardPage() {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    apiRequest<DashboardResponse>("/api/interviews/dashboard")
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-56 bg-brand-pale/60 rounded animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 bg-white border border-brand-sage/50 rounded-xl animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-brand-terracotta/40 rounded-xl p-6 text-sm text-brand-terracotta">
        {error || "Could not load dashboard."}
      </div>
    );
  }

  const statCards = [
    {
      label: "Total Interviews",
      value: data.stats.totalInterviews,
      icon: FileText,
      sub: `${data.stats.draftInterviews} drafts`,
    },
    {
      label: "Published Interviews",
      value: data.stats.publishedInterviews,
      icon: Globe,
      sub: "Accepting candidates",
    },
    {
      label: "Completed Interviews",
      value: data.stats.completedInterviews,
      icon: CheckCircle2,
      sub: "Closed assessments",
    },
    {
      label: "Total Candidates",
      value: data.stats.totalCandidates,
      icon: Users,
      sub: `${data.stats.submittedCandidates} submitted`,
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-brand-slate tracking-tight">
            Recruiter Dashboard
          </h1>
          <p className="text-sm text-brand-muted mt-1">
            Real-time overview of your written interviews and candidate
            assessments.
          </p>
        </div>
        <Link
          to="/interviews/new"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-brand-slate text-white font-medium text-sm hover:bg-brand-slate/90 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Create Interview
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="bg-white border border-brand-sage/60 rounded-xl p-5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-brand-muted">
                  {card.label}
                </span>
                <div className="w-8 h-8 rounded-lg bg-brand-pale/60 text-brand-slate flex items-center justify-center">
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3 text-3xl font-semibold text-brand-slate font-mono tabular-nums">
                {card.value}
              </div>
              <div className="mt-1 text-xs text-brand-eucalyptus tabular-nums">
                {card.sub}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Interviews */}
        <div className="bg-white border border-brand-sage/60 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-brand-slate">
              Recent Interviews
            </h2>
            <Link
              to="/interviews"
              className="text-xs font-medium text-brand-eucalyptus hover:underline flex items-center gap-1 whitespace-nowrap"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {data.recentInterviews.length === 0 ? (
            <div className="py-8 text-center text-sm text-brand-muted">
              No interviews created yet.{" "}
              <Link
                to="/interviews/new"
                className="text-brand-slate font-medium underline"
              >
                Create your first interview
              </Link>
              .
            </div>
          ) : (
            <div className="divide-y divide-brand-pale">
              {data.recentInterviews.map((iv) => (
                <Link
                  key={iv.id}
                  to={`/interviews/${iv.id}`}
                  className="py-3 flex items-center justify-between gap-3 hover:bg-brand-ivory/50 px-2 -mx-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-brand-ink truncate">
                      {iv.title}
                    </p>
                    <p className="text-xs text-brand-muted capitalize tabular-nums">
                      {iv.experienceLevel} level · {iv.durationMinutes} min
                    </p>
                  </div>
                  <StatusBadge value={iv.status} />
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Recent Candidate Activity */}
        <div className="bg-white border border-brand-sage/60 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-brand-slate">
              Recent Candidate Activity
            </h2>
            <Link
              to="/reports"
              className="text-xs font-medium text-brand-eucalyptus hover:underline flex items-center gap-1 whitespace-nowrap"
            >
              View reports <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {data.recentActivity.length === 0 ? (
            <div className="py-8 text-center text-sm text-brand-muted">
              No candidate sessions recorded yet. Share a published interview
              link to begin receiving responses.
            </div>
          ) : (
            <div className="divide-y divide-brand-pale">
              {data.recentActivity.map((act) => (
                <Link
                  key={act.id}
                  to={`/reports/${act.id}`}
                  className="py-3 flex items-center justify-between gap-3 hover:bg-brand-ivory/50 px-2 -mx-2 rounded-lg transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-brand-ink truncate">
                      {act.candidateName}
                    </p>
                    <p className="text-xs text-brand-muted truncate tabular-nums">
                      {act.interviewTitle} ·{" "}
                      {new Date(act.timestamp).toLocaleDateString()}
                    </p>
                  </div>
                  <StatusBadge value={act.status} />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
