import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Printer,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { apiRequest } from "../lib/api.ts";
import { StatusBadge } from "../components/StatusBadge.tsx";
import { IntegrityDisclaimer } from "../components/IntegrityDisclaimer.tsx";
import type {
  Interview,
  InterviewQuestion,
  QuestionEvaluationItem,
  RubricWeights,
} from "../lib/types.ts";

interface ReportPayload {
  session: {
    id: number;
    status: string;
    startedAt: string | null;
    submittedAt: string | null;
    evaluationError: string | null;
  };
  candidate: {
    id: number;
    fullName: string;
    email: string;
    phone: string | null;
    currentRole: string | null;
    yearsExperience: number | null;
    linkedinOrPortfolio: string | null;
  };
  interview: Interview;
  questions: InterviewQuestion[];
  answers: Array<{
    id: number;
    questionId: number;
    isFollowUp: boolean;
    followUpPrompt: string | null;
    responseText: string;
    wordCount: number;
    startedAt: string;
    savedAt: string;
    submittedAt: string | null;
  }>;
  integrityEvents: Array<{
    id: number;
    questionId: number | null;
    eventType: string;
    details: string | null;
    occurredAt: string;
  }>;
  integritySummary: {
    copyCount: number;
    pasteCount: number;
    tabHiddenCount: number;
    windowBlurCount: number;
    fullscreenExitCount: number;
    indicatorCount: number;
    totalEvents: number;
    neutralSummary: string[];
  };
  evaluation: {
    id: number;
    overallScore: number;
    rubricBreakdown: RubricWeights;
    questionEvaluations: QuestionEvaluationItem[];
    summaryExplanation: string;
    strengths: string[];
    areasForImprovement: string[];
    evaluationMode: "live_ai" | "demo_mode";
    modelUsed: string;
    evaluatedAt: string;
  } | null;
  review: {
    decisionStatus: "under_review" | "shortlisted" | "rejected" | "selected";
    notes: string;
    updatedAt: string | null;
  };
}

const EVENT_LABELS: Record<string, string> = {
  session_started: "Interview session started",
  session_submitted: "Interview responses submitted",
  copy: "Clipboard copy action occurred",
  paste: "Clipboard paste action occurred in response field",
  tab_hidden: "Browser tab lost visibility",
  tab_visible: "Returned to interview tab",
  window_blur: "Browser window lost focus",
  fullscreen_enter: "Entered fullscreen mode",
  fullscreen_exit: "Exited fullscreen mode",
};

export function ReportDetailPage() {
  const { sessionId } = useParams();
  const [data, setData] = useState<ReportPayload | null>(null);
  const [decisionStatus, setDecisionStatus] = useState<
    "under_review" | "shortlisted" | "rejected" | "selected"
  >("under_review");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [savingReview, setSavingReview] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadReport() {
    setLoading(true);
    try {
      const res = await apiRequest<ReportPayload>(`/api/reports/${sessionId}`);
      setData(res);
      setDecisionStatus(res.review.decisionStatus);
      setNotes(res.review.notes);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load report");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReport();
  }, [sessionId]);

  async function runEvaluation(useDemoMode = false) {
    setEvaluating(true);
    setError("");
    setMessage("");
    try {
      await apiRequest(`/api/reports/${sessionId}/evaluate`, {
        method: "POST",
        body: JSON.stringify({ useDemoMode }),
      });
      await loadReport();
      setMessage(
        useDemoMode
          ? "Demo Mode rubric evaluation completed."
          : "AI competency evaluation updated."
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Evaluation failed");
    } finally {
      setEvaluating(false);
    }
  }

  async function saveReview(e: React.FormEvent) {
    e.preventDefault();
    setSavingReview(true);
    setError("");
    setMessage("");
    try {
      await apiRequest(`/api/reports/${sessionId}/review`, {
        method: "PUT",
        body: JSON.stringify({ decisionStatus, notes }),
      });
      setMessage("Recruiter decision and notes saved.");
      await loadReport();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save review");
    } finally {
      setSavingReview(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6 max-w-5xl">
        <div className="h-6 w-40 bg-brand-pale/60 rounded animate-pulse" />
        <div className="h-32 bg-white border border-brand-sage/50 rounded-xl animate-pulse" />
        <div className="h-64 bg-white border border-brand-sage/50 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-white border border-brand-terracotta/40 rounded-xl p-6 text-sm text-brand-terracotta">
        {error || "Report not found."}
      </div>
    );
  }

  const evalByAnswerId = new Map(
    (data.evaluation?.questionEvaluations || []).map((ev) => [ev.answerId, ev])
  );
  const questionMap = new Map(data.questions.map((q) => [q.id, q]));

  const evalItems = data.evaluation?.questionEvaluations || [];
  const avgCategory = (key: keyof RubricWeights) =>
    evalItems.length > 0
      ? Math.round(
          evalItems.reduce((sum, item) => sum + item[key], 0) / evalItems.length
        )
      : 0;

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <Link
          to="/reports"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-slate hover:underline whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Reports
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {(data.session.status === "submitted" ||
            data.session.status === "evaluated") && (
            <button
              type="button"
              onClick={() => runEvaluation(false)}
              disabled={evaluating}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-pale/70 text-brand-slate border border-brand-sage text-xs font-medium hover:bg-brand-pale transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${evaluating ? "animate-spin" : ""}`}
              />
              {evaluating
                ? "Evaluating..."
                : data.evaluation
                  ? "Re-run AI Evaluation"
                  : "Run AI Evaluation"}
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-slate text-white text-xs font-medium hover:bg-brand-slate/90 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-brand-terracotta/10 border border-brand-terracotta/30 text-brand-terracotta text-sm space-y-2 no-print">
          <p>{error}</p>
          {(data.session.status === "submitted" ||
            data.session.status === "evaluated") && (
            <button
              type="button"
              onClick={() => runEvaluation(true)}
              disabled={evaluating}
              className="px-3.5 py-1.5 rounded-lg bg-white border border-brand-sage text-brand-slate text-xs font-medium hover:bg-brand-ivory transition-colors"
            >
              Run Demo Mode Evaluation Instead
            </button>
          )}
        </div>
      )}

      {message && (
        <div className="p-3.5 rounded-xl bg-brand-pale border border-brand-eucalyptus/40 text-brand-slate text-sm no-print">
          {message}
        </div>
      )}

      {/* 1. Candidate Information & Overall Competency Score */}
      <section className="bg-white border border-brand-sage/60 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold text-brand-slate">
              {data.candidate.fullName}
            </h1>
            <StatusBadge value={decisionStatus} />
            <StatusBadge value={data.session.status} />
          </div>
          <p className="text-sm text-brand-ink">
            Role: <strong>{data.interview.title}</strong> ·{" "}
            <span className="capitalize">{data.interview.experienceLevel}</span>{" "}
            level
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-brand-muted tabular-nums">
            <span>{data.candidate.email}</span>
            {data.candidate.currentRole && (
              <>
                <span aria-hidden="true">·</span>
                <span>{data.candidate.currentRole}</span>
              </>
            )}
            {data.candidate.yearsExperience !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span>{data.candidate.yearsExperience} yrs experience</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>
              Submitted{" "}
              {data.session.submittedAt
                ? new Date(data.session.submittedAt).toLocaleString()
                : "Not submitted"}
            </span>
          </div>
        </div>

        <div className="shrink-0 md:border-l md:border-brand-pale md:pl-8 text-left md:text-right">
          <div className="text-xs font-semibold text-brand-muted">
            Overall Competency Score
          </div>
          <div className="text-4xl font-semibold text-brand-slate font-mono tabular-nums mt-1">
            {data.evaluation ? `${data.evaluation.overallScore}` : "—"}
            <span className="text-base text-brand-muted font-normal">/100</span>
          </div>
        </div>
      </section>

      {/* 2. Competency Evaluation, Rubric Breakdown, Strengths & Weaknesses */}
      {data.evaluation ? (
        <section className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-pale pb-3">
            <h2 className="text-base font-semibold text-brand-slate">
              Competency &amp; Technical Evaluation
            </h2>
            <span className="text-xs text-brand-muted font-mono">
              {data.evaluation.evaluationMode === "demo_mode"
                ? "Demo Mode Evaluation"
                : `Model: ${data.evaluation.modelUsed}`}
            </span>
          </div>

          <p className="text-sm leading-relaxed text-brand-ink">
            {data.evaluation.summaryExplanation}
          </p>

          {/* 4-column Rubric Category Breakdown */}
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-brand-pale border-t border-b border-brand-pale py-4">
            {[
              {
                label: "Technical Accuracy",
                weight: data.evaluation.rubricBreakdown.technicalAccuracy,
                val: avgCategory("technicalAccuracy"),
              },
              {
                label: "Relevance",
                weight: data.evaluation.rubricBreakdown.relevance,
                val: avgCategory("relevance"),
              },
              {
                label: "Completeness",
                weight: data.evaluation.rubricBreakdown.completeness,
                val: avgCategory("completeness"),
              },
              {
                label: "Conceptual Depth",
                weight:
                  data.evaluation.rubricBreakdown.conceptualUnderstanding,
                val: avgCategory("conceptualUnderstanding"),
              },
            ].map((item, idx) => (
              <div
                key={item.label}
                className={`py-2 sm:py-0 ${
                  idx === 0
                    ? "sm:pr-4"
                    : idx === 3
                      ? "sm:pl-4"
                      : "sm:px-4"
                }`}
              >
                <div className="text-xs text-brand-muted">
                  {item.label} ({item.weight}%)
                </div>
                <div className="text-2xl font-semibold text-brand-slate font-mono tabular-nums mt-1">
                  {item.val}
                  <span className="text-xs text-brand-muted font-normal">
                    /100
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Strengths & Areas for Improvement */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h3 className="text-xs font-semibold text-brand-eucalyptus mb-2.5">
                Observed Strengths
              </h3>
              <ul className="space-y-2 text-sm text-brand-ink">
                {data.evaluation.strengths.map((s, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-brand-eucalyptus shrink-0 mt-0.5" />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-brand-slate mb-2.5">
                Weaknesses &amp; Areas for Improvement
              </h3>
              <ul className="space-y-2 text-sm text-brand-ink">
                {data.evaluation.areasForImprovement.map((a, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-brand-slate shrink-0 mt-0.5" />
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-brand-slate">
            Competency Evaluation Pending
          </h2>
          <p className="text-sm text-brand-muted">
            {data.session.evaluationError
              ? `Last evaluation attempt reported: ${data.session.evaluationError}`
              : "This submission has not been evaluated yet."}
          </p>
          {(data.session.status === "submitted" ||
            data.session.status === "evaluated") && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => runEvaluation(false)}
                disabled={evaluating}
                className="px-4 py-2 rounded-lg bg-brand-slate text-white text-xs font-medium hover:bg-brand-slate/90 transition-colors"
              >
                {evaluating ? "Evaluating..." : "Run AI Evaluation"}
              </button>
              <button
                type="button"
                onClick={() => runEvaluation(true)}
                disabled={evaluating}
                className="px-4 py-2 rounded-lg bg-brand-pale/70 text-brand-slate border border-brand-sage text-xs font-medium hover:bg-brand-pale transition-colors"
              >
                Run Demo Mode Evaluation
              </button>
            </div>
          )}
        </section>
      )}

      {/* 3. Question-by-Question Written Responses & Evidence */}
      <section className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-6">
        <h2 className="text-base font-semibold text-brand-slate border-b border-brand-pale pb-3">
          Written Responses &amp; Evidence Citations
        </h2>

        {data.answers.length === 0 ? (
          <p className="text-sm text-brand-muted">
            No written answers recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-brand-pale">
            {data.answers.map((ans, idx) => {
              const q = questionMap.get(ans.questionId);
              const ev = evalByAnswerId.get(ans.id);
              const prompt = ans.isFollowUp
                ? ans.followUpPrompt || "Adaptive Follow-Up Question"
                : q?.prompt || "Question";

              return (
                <div key={ans.id} className="py-6 first:pt-0 last:pb-0 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs text-brand-muted">
                      <span className="font-semibold text-brand-slate">
                        {ans.isFollowUp
                          ? "Adaptive Follow-Up"
                          : `Response ${idx + 1}`}
                      </span>
                      {q && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{q.skillTag}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {ans.wordCount} words
                      </span>
                    </div>

                    {ev && (
                      <span className="font-mono tabular-nums text-sm font-semibold text-brand-slate">
                        Score: {ev.score}/100
                      </span>
                    )}
                  </div>

                  <p className="text-sm font-medium text-brand-slate">
                    {prompt}
                  </p>

                  <div className="rounded-lg bg-brand-ivory/70 border border-brand-pale p-4 text-sm text-brand-ink whitespace-pre-wrap leading-relaxed">
                    {ans.responseText.trim() || "(No response submitted)"}
                  </div>

                  {ev && (
                    <div className="pt-2 space-y-2 text-xs text-brand-ink">
                      <div className="flex flex-wrap gap-4 text-brand-muted font-mono tabular-nums">
                        <span>Accuracy: {ev.technicalAccuracy}</span>
                        <span>Relevance: {ev.relevance}</span>
                        <span>Completeness: {ev.completeness}</span>
                        <span>Conceptual: {ev.conceptualUnderstanding}</span>
                      </div>
                      <p className="text-sm text-brand-ink leading-relaxed">
                        {ev.explanation}
                      </p>
                      <p className="text-xs text-brand-muted italic">
                        Evidence cited: {ev.evidenceQuote}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Integrity Indicators & Chronological Activity Timeline (Strictly Separate) */}
      <section className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-brand-pale pb-3">
          <div>
            <h2 className="text-base font-semibold text-brand-slate">
              Integrity Indicators &amp; Activity Timeline
            </h2>
            <p className="text-xs text-brand-muted mt-0.5">
              Observable browser events recorded separately from the
              candidate&apos;s competency score.
            </p>
          </div>
          <div className="text-xs font-semibold text-brand-slate font-mono tabular-nums">
            Recorded events: {data.integritySummary.totalEvents}
          </div>
        </div>

        <IntegrityDisclaimer />

        {/* Neutral Event Counts */}
        <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-brand-pale border-t border-b border-brand-pale py-3">
          {[
            { label: "Copy Events", value: data.integritySummary.copyCount },
            { label: "Paste Events", value: data.integritySummary.pasteCount },
            {
              label: "Tab Switches",
              value: data.integritySummary.tabHiddenCount,
            },
            {
              label: "Focus Loss",
              value: data.integritySummary.windowBlurCount,
            },
            {
              label: "Fullscreen Exits",
              value: data.integritySummary.fullscreenExitCount,
            },
          ].map((stat, idx) => (
            <div
              key={stat.label}
              className={`py-2 sm:py-0 ${
                idx === 0 ? "sm:pr-4" : idx === 4 ? "sm:pl-4" : "sm:px-4"
              }`}
            >
              <div className="text-xs text-brand-muted">{stat.label}</div>
              <div className="text-xl font-semibold text-brand-slate font-mono tabular-nums mt-0.5">
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        {/* Neutral Observable Summary */}
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-brand-slate">
            Observable Event Summary
          </div>
          <ul className="text-xs text-brand-ink space-y-1 list-disc list-inside">
            {data.integritySummary.neutralSummary.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </div>

        {/* Chronological Activity Timeline */}
        <div className="pt-2 border-t border-brand-pale">
          <h3 className="text-xs font-semibold text-brand-slate mb-2">
            Chronological Session Timeline
          </h3>
          {data.integrityEvents.length === 0 ? (
            <p className="text-sm text-brand-eucalyptus">
              No session events have been recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-brand-pale text-xs">
              {data.integrityEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                >
                  <div className="text-brand-ink">
                    <span className="font-medium">
                      {EVENT_LABELS[ev.eventType] || ev.eventType}
                    </span>
                    {ev.details && (
                      <span className="text-brand-muted"> — {ev.details}</span>
                    )}
                  </div>
                  <span className="font-mono tabular-nums text-brand-muted shrink-0">
                    {new Date(ev.occurredAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 5. Recruiter Review & Decision */}
      <form
        onSubmit={saveReview}
        className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-4 no-print"
      >
        <div className="border-b border-brand-pale pb-3">
          <h2 className="text-base font-semibold text-brand-slate">
            Recruiter Review &amp; Final Decision
          </h2>
          <p className="text-xs text-brand-muted mt-0.5">
            AI evaluation supports your review; the recruiter makes the final
            hiring decision.
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold text-brand-slate mb-2">
            Candidate Decision
          </label>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { value: "under_review", label: "Under Review" },
                { value: "shortlisted", label: "Shortlisted" },
                { value: "selected", label: "Selected" },
                { value: "rejected", label: "Rejected" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setDecisionStatus(opt.value)}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  decisionStatus === opt.value
                    ? "bg-brand-slate text-white border-brand-slate"
                    : "bg-white text-brand-slate border-brand-sage hover:bg-brand-pale/40"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-brand-slate mb-1.5">
            Recruiter Notes
          </label>
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Record interview observations, follow-up talking points, or hiring rationale..."
            className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-sm text-brand-ink"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs text-brand-muted tabular-nums">
            {data.review.updatedAt
              ? `Last updated ${new Date(data.review.updatedAt).toLocaleString()}`
              : "Not yet reviewed"}
          </span>
          <button
            type="submit"
            disabled={savingReview}
            className="w-full sm:w-auto px-4 py-2.5 rounded-lg bg-brand-eucalyptus text-white text-sm font-medium hover:bg-brand-eucalyptus/90 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {savingReview ? "Saving..." : "Save Decision & Notes"}
          </button>
        </div>
      </form>
    </div>
  );
}
