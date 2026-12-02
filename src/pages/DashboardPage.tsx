import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Plus,
  FileText,
  Globe,
  CheckCircle2,
  Users,
  ArrowRight,
  ClipboardCheck,
  Mic,
  Video,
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
    evaluatedCandidates: number;
    averageScore: number | null;
    shortlistedOrSelected: number;
  };
  recentActivity: Array<{
    id: number;
    candidateName: string;
    interviewTitle: string;
    status: string;
    overallScore: number | null;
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
        <div className="h-28 bg-white border border-brand-sage/50 rounded-xl animate-pulse" />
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
      label: "Active / Published",
      value: data.stats.publishedInterviews,
      icon: Globe,
      sub: "Accepting candidates",
    },
    {
      label: "Completed",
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
            Overview of your written interviews, candidate submissions, and
            competency assessments.
          </p>
        </div>
        <Link
          to="/interviews/new"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-brand-slate text-white font-medium text-sm hover:bg-brand-slate/90 transition-colors duration-150 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Create Interview
        </Link>
      </div>

      {/* Primary KPI Strip */}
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

      {/* Candidate Assessment Overview */}
      <section className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-brand-pale pb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-brand-pale/60 text-brand-slate flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-brand-slate">
                Candidate Assessment Overview
              </h2>
              <p className="text-xs text-brand-muted">
                Aggregated competency progress across all written interview
                submissions.
              </p>
            </div>
          </div>
          <Link
            to="/reports"
            className="text-xs font-medium text-brand-eucalyptus hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            Review assessment reports <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-brand-pale">
          <div className="py-2 md:py-0 md:pr-6">
            <div className="text-xs text-brand-muted">Evaluated Submissions</div>
            <div className="mt-1 text-2xl font-semibold text-brand-slate font-mono tabular-nums">
              {data.stats.evaluatedCandidates}
            </div>
            <div className="mt-0.5 text-xs text-brand-muted tabular-nums">
              of {data.stats.submittedCandidates} submitted responses
            </div>
          </div>

          <div className="py-3 md:py-0 md:px-6">
            <div className="text-xs text-brand-muted">
              Average Competency Score
            </div>
            <div className="mt-1 text-2xl font-semibold text-brand-slate font-mono tabular-nums">
              {data.stats.averageScore !== null
                ? `${data.stats.averageScore}/100`
                : "—"}
            </div>
            <div className="mt-0.5 text-xs text-brand-muted">
              Rubric-weighted score across evaluated sessions
            </div>
          </div>

          <div className="py-2 md:py-0 md:pl-6">
            <div className="text-xs text-brand-muted">
              Shortlisted &amp; Selected
            </div>
            <div className="mt-1 text-2xl font-semibold text-brand-eucalyptus font-mono tabular-nums">
              {data.stats.shortlistedOrSelected}
            </div>
            <div className="mt-0.5 text-xs text-brand-muted">
              Candidates advanced after recruiter review
            </div>
          </div>
        </div>
      </section>

      {/* Assessment Modes Overview */}
      <section className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-brand-pale pb-3">
          <div>
            <h2 className="text-base font-semibold text-brand-slate">
              Assessment Modes
            </h2>
            <p className="text-xs text-brand-muted">
              Written Interview is operational today; Voice and Video interviews
              are upcoming platform modes.
            </p>
          </div>
          <Link
            to="/interviews/new"
            className="text-xs font-medium text-brand-eucalyptus hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            Configure written interview <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-brand-pale">
          <div className="py-2 md:py-0 md:pr-6 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-brand-slate">
                <FileText className="w-4 h-4 text-brand-eucalyptus" />
                Written Interview
              </span>
              <span className="text-xs font-semibold text-brand-eucalyptus">
                Operational
              </span>
            </div>
            <p className="text-xs text-brand-muted leading-relaxed">
              Typed structured assessments, adaptive follow-ups, browser
              integrity indicators, and rubric-weighted evaluation reports.
            </p>
          </div>

          <div className="py-3 md:py-0 md:px-6 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-brand-slate">
                <Mic className="w-4 h-4 text-brand-muted" />
                Voice Interview
              </span>
              <span className="text-xs font-medium text-brand-muted">
                Coming Soon
              </span>
            </div>
            <p className="text-xs text-brand-muted leading-relaxed">
              Spoken response interviews and audio competency evaluation planned
              for an upcoming release.
            </p>
          </div>

          <div className="py-2 md:py-0 md:pl-6 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-brand-slate">
                <Video className="w-4 h-4 text-brand-muted" />
                Video Interview
              </span>
              <span className="text-xs font-medium text-brand-muted">
                Coming Soon
              </span>
            </div>
            <p className="text-xs text-brand-muted leading-relaxed">
              Recorded video assessment workflows planned for future platform
              expansion.
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Interviews */}
        <section className="bg-white border border-brand-sage/60 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-brand-slate">
              Recent Interviews
            </h2>
            <Link
              to="/interviews"
              className="text-xs font-medium text-brand-eucalyptus hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {data.recentInterviews.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm text-brand-muted">
                No written interviews created yet.
              </p>
              <Link
                to="/interviews/new"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-pale/70 text-brand-slate border border-brand-sage text-xs font-medium hover:bg-brand-pale transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Create your first interview
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-brand-pale">
              {data.recentInterviews.map((iv) => (
                <Link
                  key={iv.id}
                  to={`/interviews/${iv.id}`}
                  className="py-3 flex items-center justify-between gap-3 hover:bg-brand-ivory/50 px-2 -mx-2 rounded-lg transition-colors duration-150"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-brand-ink truncate">
                      {iv.title}
                    </p>
                    <p className="text-xs text-brand-muted capitalize tabular-nums">
                      {iv.experienceLevel} level ·{" "}
                      {iv.hasTimeLimit === false
                        ? "Untimed"
                        : `${iv.durationMinutes} min`}
                    </p>
                  </div>
                  <StatusBadge value={iv.status} />
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Recent Candidate Activity */}
        <section className="bg-white border border-brand-sage/60 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-brand-slate">
              Recent Candidate Activity
            </h2>
            <Link
              to="/reports"
              className="text-xs font-medium text-brand-eucalyptus hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              View reports <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {data.recentActivity.length === 0 ? (
            <div className="py-10 text-center text-sm text-brand-muted">
              No candidate sessions recorded yet. Publish an interview and share
              the invitation link to begin receiving responses.
            </div>
          ) : (
            <div className="divide-y divide-brand-pale">
              {data.recentActivity.map((act) => (
                <Link
                  key={act.id}
                  to={`/reports/${act.id}`}
                  className="py-3 flex items-center justify-between gap-3 hover:bg-brand-ivory/50 px-2 -mx-2 rounded-lg transition-colors duration-150"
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
                  <div className="flex items-center gap-3 shrink-0">
                    {act.overallScore !== null && (
                      <span className="text-xs font-mono tabular-nums font-semibold text-brand-slate">
                        {act.overallScore}/100
                      </span>
                    )}
                    <StatusBadge value={act.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
