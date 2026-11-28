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
    pasteCount: number;
    tabHiddenCount: number;
    fullscreenExitCount: number;
    totalEvents: number;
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
  paste: "Paste detected in response field",
  tab_hidden: "Switched away from interview tab",
  tab_visible: "Returned to interview tab",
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
          ? "Explicit Demo Mode evaluation completed."
          : "AI evaluation updated."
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
      <div className="py-12 text-center text-sm text-brand-muted">
        Loading assessment report...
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

  // Compute average competency category scores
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
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-slate hover:underline"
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-pale/70 text-brand-slate border border-brand-sage text-xs font-medium hover:bg-brand-pale transition-colors whitespace-nowrap"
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
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-slate text-white text-xs font-medium hover:bg-brand-slate/90 transition-colors whitespace-nowrap"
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
              className="px-3 py-1.5 rounded-lg bg-white border border-brand-sage text-brand-slate text-xs font-medium hover:bg-brand-ivory"
            >
              Run Explicit Demo Mode Evaluation
            </button>
          )}
        </div>
      )}

      {message && (
        <div className="p-3.5 rounded-xl bg-brand-pale border border-brand-eucalyptus/40 text-brand-slate text-sm no-print">
          {message}
        </div>
      )}

      {/* Candidate Header & Overall Score */}
      <div className="bg-white border border-brand-sage/60 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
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
              Interview date:{" "}
              {data.session.submittedAt
                ? new Date(data.session.submittedAt).toLocaleString()
                : "Not submitted"}
            </span>
          </div>
        </div>

        <div className="shrink-0 bg-brand-ivory border border-brand-sage/70 rounded-xl px-6 py-4 text-center">
          <div className="text-xs font-semibold text-brand-muted">
            Overall Competency Score
          </div>
          <div className="text-4xl font-semibold text-brand-slate font-mono tabular-nums mt-1">
            {data.evaluation ? `${data.evaluation.overallScore}` : "—"}
            <span className="text-base text-brand-muted font-normal">/100</span>
          </div>
        </div>
      </div>

      {/* AI Evaluation Summary & Rubric Breakdown */}
      {data.evaluation ? (
        <div className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-pale pb-3">
            <h2 className="text-base font-semibold text-brand-slate">
              Competency Evaluation &amp; Rubric Breakdown
            </h2>
            <span className="text-xs text-brand-muted font-mono">
              {data.evaluation.evaluationMode === "demo_mode"
                ? "Explicit Demo Mode"
                : `AI Model: ${data.evaluation.modelUsed}`}
            </span>
          </div>

          <p className="text-sm leading-relaxed text-brand-ink">
            {data.evaluation.summaryExplanation}
          </p>

          {/* 4-column Rubric Category Breakdown */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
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
            ].map((item) => (
              <div
                key={item.label}
                className="bg-brand-ivory/70 border border-brand-pale rounded-lg p-3.5"
              >
                <div className="text-xs text-brand-muted">
                  {item.label} ({item.weight}%)
                </div>
                <div className="text-xl font-semibold text-brand-slate font-mono tabular-nums mt-1">
                  {item.val}/100
                </div>
              </div>
            ))}
          </div>

          {/* Strengths & Improvements */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-brand-pale">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-brand-eucalyptus mb-2">
                Observed Strengths
              </h3>
              <ul className="space-y-1.5 text-sm text-brand-ink">
                {data.evaluation.strengths.map((s, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-brand-eucalyptus shrink-0 mt-0.5" />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-brand-slate mb-2">
                Areas for Improvement / Follow-up
              </h3>
              <ul className="space-y-1.5 text-sm text-brand-ink">
                {data.evaluation.areasForImprovement.map((a, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-brand-slate shrink-0 mt-0.5" />
                    <span>{a}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-brand-slate">
            AI Evaluation Pending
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
                className="px-4 py-2 rounded-lg bg-brand-slate text-white text-xs font-medium hover:bg-brand-slate/90"
              >
                {evaluating ? "Evaluating..." : "Run Gemini AI Evaluation"}
              </button>
              <button
                type="button"
                onClick={() => runEvaluation(true)}
                disabled={evaluating}
                className="px-4 py-2 rounded-lg bg-brand-pale/70 text-brand-slate border border-brand-sage text-xs font-medium hover:bg-brand-pale"
              >
                Run Explicit Demo Mode Evaluation
              </button>
            </div>
          )}
        </div>
      )}

      {/* Question-by-Question Answers & Evidence */}
      <div className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-6">
        <h2 className="text-base font-semibold text-brand-slate border-b border-brand-pale pb-3">
          Written Responses &amp; Item Evaluations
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
                      <p className="text-sm text-brand-ink">{ev.explanation}</p>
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
      </div>

      {/* Integrity Monitoring Timeline */}
      <div className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-pale pb-3">
          <h2 className="text-base font-semibold text-brand-slate">
            Session Integrity Indicators
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-xs text-brand-muted font-mono tabular-nums">
            <span>Paste events: {data.integritySummary.pasteCount}</span>
            <span aria-hidden="true">·</span>
            <span>Tab switches: {data.integritySummary.tabHiddenCount}</span>
            <span aria-hidden="true">·</span>
            <span>
              Fullscreen exits: {data.integritySummary.fullscreenExitCount}
            </span>
          </div>
        </div>

        <IntegrityDisclaimer />

        {data.integrityEvents.length === 0 ? (
          <p className="text-sm text-brand-eucalyptus">
            No paste, tab-switch, or fullscreen-exit indicators were recorded
            during this session.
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
                  {new Date(ev.occurredAt).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recruiter Review & Decision */}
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
                className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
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

        <div className="flex items-center justify-between">
          <span className="text-xs text-brand-muted">
            {data.review.updatedAt
              ? `Last updated ${new Date(data.review.updatedAt).toLocaleString()}`
              : "Not yet reviewed"}
          </span>
          <button
            type="submit"
            disabled={savingReview}
            className="px-4 py-2.5 rounded-lg bg-brand-eucalyptus text-white text-sm font-medium hover:bg-brand-eucalyptus/90 transition-colors disabled:opacity-50"
          >
            {savingReview ? "Saving..." : "Save Decision & Notes"}
          </button>
        </div>
      </form>
    </div>
  );
}
