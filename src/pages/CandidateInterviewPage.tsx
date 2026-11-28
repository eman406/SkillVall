import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Clock,
  ChevronLeft,
  ChevronRight,
  Save,
  CheckCircle2,
  Maximize2,
  Send,
  ShieldCheck,
  MessageSquarePlus,
} from "lucide-react";
import { BrandLogo } from "../components/BrandLogo.tsx";
import { StatusBadge } from "../components/StatusBadge.tsx";
import { apiRequest } from "../lib/api.ts";

interface CandidateSessionPayload {
  session: {
    status: "registered" | "in_progress" | "submitted" | "evaluated";
    startedAt: string | null;
    submittedAt: string | null;
    currentQuestionIndex: number;
  };
  candidate: {
    fullName: string;
    email: string;
  };
  interview: {
    id: number;
    title: string;
    requiredSkills: string[];
    experienceLevel: string;
    durationMinutes: number;
    requireFullscreen: boolean;
    allowFollowUps: boolean;
    maxFollowUpsPerInterview: number;
    instructions: string;
    organization: string;
  };
  questions: Array<{
    id: number;
    orderIndex: number;
    questionType: "technical" | "competency";
    prompt: string;
    skillTag: string;
  }>;
  answers: Array<{
    id: number;
    questionId: number;
    isFollowUp: boolean;
    followUpPrompt: string | null;
    parentAnswerId: number | null;
    responseText: string;
    savedAt: string;
  }>;
}

export function CandidateInterviewPage() {
  const { token } = useParams();

  const [data, setData] = useState<CandidateSessionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [currentIndex, setCurrentIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [lastSavedText, setLastSavedText] = useState("");
  const [checkingFollowUp, setCheckingFollowUp] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);

  const currentQuestionIdRef = useRef<number | null>(null);

  const loadSession = useCallback(async () => {
    try {
      const res = await apiRequest<CandidateSessionPayload>(
        `/api/candidate/session/${token}`,
        {},
        false
      );
      setData(res);
      setCurrentIndex(res.session.currentQuestionIndex || 0);

      const initialDrafts: Record<string, string> = {};
      for (const a of res.answers) {
        const key = a.isFollowUp ? `followup_${a.id}` : `q_${a.questionId}`;
        initialDrafts[key] = a.responseText;
      }
      setDrafts(initialDrafts);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load session");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const currentQuestion = data?.questions[currentIndex] || null;
  useEffect(() => {
    currentQuestionIdRef.current = currentQuestion?.id ?? null;
  }, [currentQuestion]);

  // Countdown Timer
  useEffect(() => {
    if (
      !data ||
      data.session.status !== "in_progress" ||
      !data.session.startedAt
    ) {
      return;
    }

    const endMs =
      new Date(data.session.startedAt).getTime() +
      data.interview.durationMinutes * 60 * 1000;

    const tick = () => {
      const diff = Math.max(0, Math.floor((endMs - Date.now()) / 1000));
      setRemainingSeconds(diff);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [data]);

  // Integrity Monitoring: Tab Visibility & Fullscreen Transitions (active only during in_progress)
  const recordIntegrityEvent = useCallback(
    async (
      eventType:
        | "paste"
        | "tab_hidden"
        | "tab_visible"
        | "fullscreen_enter"
        | "fullscreen_exit",
      details?: string
    ) => {
      if (!token) return;
      try {
        await apiRequest(
          `/api/candidate/session/${token}/integrity`,
          {
            method: "POST",
            body: JSON.stringify({
              eventType,
              questionId: currentQuestionIdRef.current,
              details,
            }),
          },
          false
        );
      } catch {
        // Never interrupt candidate writing flow if logging fails transiently
      }
    },
    [token]
  );

  useEffect(() => {
    if (!data || data.session.status !== "in_progress") return;

    const onVisibilityChange = () => {
      if (document.hidden) {
        recordIntegrityEvent("tab_hidden", "Browser tab lost focus");
      } else {
        recordIntegrityEvent("tab_visible", "Returned to interview tab");
      }
    };

    const onFullscreenChange = () => {
      if (!data.interview.requireFullscreen) return;
      if (document.fullscreenElement) {
        recordIntegrityEvent("fullscreen_enter", "Fullscreen entered");
      } else {
        recordIntegrityEvent("fullscreen_exit", "Fullscreen exited");
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("fullscreenchange", onFullscreenChange);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, [data, recordIntegrityEvent]);

  async function handleStartInterview() {
    setError("");
    try {
      if (data?.interview.requireFullscreen && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen().catch(() => {});
      }
      await apiRequest(
        `/api/candidate/session/${token}/start`,
        { method: "POST" },
        false
      );
      await loadSession();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start interview");
    }
  }

  async function saveCurrentResponses(targetIndex?: number) {
    if (!data || !currentQuestion) return;
    setSaving(true);
    try {
      const primaryText = drafts[`q_${currentQuestion.id}`] || "";
      const primaryRes = await apiRequest<{
        answer: CandidateSessionPayload["answers"][number];
      }>(
        `/api/candidate/session/${token}/answer`,
        {
          method: "POST",
          body: JSON.stringify({
            questionId: currentQuestion.id,
            responseText: primaryText,
            currentQuestionIndex: targetIndex ?? currentIndex,
          }),
        },
        false
      );

      const followUp = data.answers.find(
        (a) => a.questionId === currentQuestion.id && a.isFollowUp
      );
      if (followUp) {
        const followText = drafts[`followup_${followUp.id}`] || "";
        await apiRequest(
          `/api/candidate/session/${token}/answer`,
          {
            method: "POST",
            body: JSON.stringify({
              questionId: currentQuestion.id,
              answerId: followUp.id,
              responseText: followText,
              currentQuestionIndex: targetIndex ?? currentIndex,
            }),
          },
          false
        );
      }

      setData((prev) => {
        if (!prev) return prev;
        const others = prev.answers.filter(
          (a) => !(a.questionId === currentQuestion.id && !a.isFollowUp)
        );
        return {
          ...prev,
          answers: [...others, primaryRes.answer],
        };
      });

      setLastSavedText(`Saved at ${new Date().toLocaleTimeString()}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save response");
    } finally {
      setSaving(false);
    }
  }

  async function handleCheckFollowUp() {
    if (!data || !currentQuestion) return;
    const primaryText = (drafts[`q_${currentQuestion.id}`] || "").trim();
    if (!primaryText) return;

    await saveCurrentResponses();
    setCheckingFollowUp(true);
    try {
      const res = await apiRequest<{
        followUpCreated: boolean;
        followUpAnswer?: CandidateSessionPayload["answers"][number];
      }>(
        `/api/candidate/session/${token}/follow-up`,
        {
          method: "POST",
          body: JSON.stringify({
            questionId: currentQuestion.id,
            responseText: primaryText,
          }),
        },
        false
      );

      if (res.followUpCreated && res.followUpAnswer) {
        const fu = res.followUpAnswer;
        setData((prev) =>
          prev ? { ...prev, answers: [...prev.answers, fu] } : prev
        );
        setDrafts((prev) => ({
          ...prev,
          [`followup_${fu.id}`]: fu.responseText || "",
        }));
      }
    } finally {
      setCheckingFollowUp(false);
    }
  }

  async function goToQuestion(nextIdx: number) {
    if (!data) return;
    await saveCurrentResponses(nextIdx);
    setCurrentIndex(nextIdx);
  }

  async function handleSubmitInterview() {
    setSubmitting(true);
    setError("");
    try {
      await saveCurrentResponses();
      await apiRequest(
        `/api/candidate/session/${token}/submit`,
        { method: "POST" },
        false
      );
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      setShowSubmitModal(false);
      await loadSession();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to submit interview");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-brand-ivory flex items-center justify-center p-6 text-sm text-brand-muted">
        Loading your written interview session...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-brand-ivory flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-brand-sage/60 rounded-xl p-8 text-center space-y-3">
          <div className="flex justify-center">
            <BrandLogo />
          </div>
          <h1 className="text-lg font-semibold text-brand-slate">
            Session Not Found
          </h1>
          <p className="text-sm text-brand-muted">
            {error || "This interview session token is invalid."}
          </p>
        </div>
      </div>
    );
  }

  // Screen A: Interview Start Screen
  if (data.session.status === "registered") {
    return (
      <div className="min-h-screen bg-brand-ivory flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-2xl w-full bg-white border border-brand-sage/60 rounded-xl p-8 space-y-6">
          <div className="flex items-center justify-between border-b border-brand-pale pb-4">
            <BrandLogo />
            <span className="text-xs text-brand-muted">
              {data.interview.organization}
            </span>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-brand-eucalyptus">
              Ready to Begin · {data.candidate.fullName}
            </p>
            <h1 className="text-2xl font-semibold text-brand-slate">
              {data.interview.title}
            </h1>
            <p className="text-sm text-brand-ink leading-relaxed">
              {data.interview.instructions}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-brand-ivory/70 border border-brand-pale rounded-xl p-4">
            <div>
              <span className="text-xs text-brand-muted block">Duration</span>
              <span className="font-semibold text-brand-slate font-mono tabular-nums">
                {data.interview.durationMinutes} minutes
              </span>
            </div>
            <div>
              <span className="text-xs text-brand-muted block">
                Follow-Up Mode
              </span>
              <span className="font-semibold text-brand-slate">
                {data.interview.allowFollowUps
                  ? "Adaptive follow-ups enabled"
                  : "Standard fixed questions"}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-brand-ivory border border-brand-sage/80 p-4 flex gap-3 items-start text-xs text-brand-ink leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-brand-eucalyptus shrink-0 mt-0.5" />
            <span>
              Once you begin, the session timer starts and SkillVal records
              paste actions in answer fields, tab visibility changes
              {data.interview.requireFullscreen
                ? ", and fullscreen transitions"
                : ""}
              .
            </span>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-brand-terracotta/10 border border-brand-terracotta/30 text-xs text-brand-terracotta">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleStartInterview}
            className="w-full py-3 rounded-lg bg-brand-slate text-white font-medium text-sm hover:bg-brand-slate/90 transition-colors"
          >
            Begin Written Interview
          </button>
        </div>
      </div>
    );
  }

  // Screen C: Submission Confirmation
  if (
    data.session.status === "submitted" ||
    data.session.status === "evaluated"
  ) {
    return (
      <div className="min-h-screen bg-brand-ivory flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-lg w-full bg-white border border-brand-sage/60 rounded-xl p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-full bg-brand-pale text-brand-eucalyptus flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold text-brand-slate">
              Assessment Submitted
            </h1>
            <p className="text-sm text-brand-ink">
              Thank you, <strong>{data.candidate.fullName}</strong>. Your written
              responses for <strong>{data.interview.title}</strong> have been
              recorded.
            </p>
          </div>
          <div className="text-xs text-brand-muted bg-brand-ivory rounded-lg p-4 border border-brand-pale space-y-1 tabular-nums">
            <p>Organization: {data.interview.organization}</p>
            <p>Candidate Email: {data.candidate.email}</p>
            {data.session.submittedAt && (
              <p>
                Submitted at:{" "}
                {new Date(data.session.submittedAt).toLocaleString()}
              </p>
            )}
          </div>
          <p className="text-xs text-brand-muted">
            The hiring team will review your written responses and follow up via
            email. You may now close this window.
          </p>
        </div>
      </div>
    );
  }

  // Screen B: Active Written Interview Workspace
  const totalQuestions = data.questions.length;
  const activeFollowUp = currentQuestion
    ? data.answers.find(
        (a) => a.questionId === currentQuestion.id && a.isFollowUp
      )
    : undefined;
  const totalFollowUpsAsked = data.answers.filter((a) => a.isFollowUp).length;
  const canCheckFollowUp =
    Boolean(data.interview.allowFollowUps) &&
    !activeFollowUp &&
    totalFollowUpsAsked < data.interview.maxFollowUpsPerInterview;

  const primaryDraft = currentQuestion
    ? drafts[`q_${currentQuestion.id}`] || ""
    : "";
  const primaryWords = primaryDraft.trim().split(/\s+/).filter(Boolean).length;

  const formatTimer = (secs: number | null) => {
    if (secs === null) return "--:--";
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const answeredCount = data.questions.filter(
    (q) => (drafts[`q_${q.id}`] || "").trim().length > 0
  ).length;

  return (
    <div className="min-h-screen bg-brand-ivory flex flex-col">
      {/* Top Assessment Header */}
      <header className="bg-white border-b border-brand-sage/60 px-4 sm:px-8 py-3.5 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <BrandLogo compact />
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-brand-slate truncate">
                {data.interview.title}
              </h1>
              <p className="text-xs text-brand-muted truncate">
                {data.candidate.fullName} · Question {currentIndex + 1} of{" "}
                {totalQuestions}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {data.interview.requireFullscreen && (
              <button
                type="button"
                onClick={() =>
                  document.documentElement.requestFullscreen?.().catch(() => {})
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-brand-sage text-xs text-brand-slate hover:bg-brand-pale/40"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                Fullscreen
              </button>
            )}

            <div className="flex items-center gap-1.5 font-mono tabular-nums text-sm font-semibold text-brand-slate bg-brand-ivory border border-brand-sage/70 px-3 py-1.5 rounded-lg">
              <Clock className="w-4 h-4 text-brand-eucalyptus" />
              {formatTimer(remainingSeconds)}
            </div>

            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-eucalyptus text-white text-xs font-medium hover:bg-brand-eucalyptus/90 transition-colors whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              Submit Interview
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="max-w-5xl mx-auto mt-3">
          <div className="w-full h-1.5 bg-brand-pale rounded-full overflow-hidden">
            <div
              className="h-full bg-brand-eucalyptus transition-all duration-200"
              style={{
                width: `${
                  totalQuestions > 0
                    ? ((currentIndex + 1) / totalQuestions) * 100
                    : 0
                }%`,
              }}
            />
          </div>
        </div>
      </header>

      {/* Main Question Editor */}
      <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-8 space-y-6">
        {error && (
          <div className="p-3.5 rounded-xl bg-brand-terracotta/10 border border-brand-terracotta/30 text-xs text-brand-terracotta">
            {error}
          </div>
        )}

        {currentQuestion && (
          <div className="bg-white border border-brand-sage/60 rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 text-xs text-brand-muted">
                <span className="font-semibold text-brand-slate font-mono tabular-nums">
                  Question {currentIndex + 1} / {totalQuestions}
                </span>
                <span aria-hidden="true">·</span>
                <span>{currentQuestion.skillTag}</span>
              </div>
              <StatusBadge value={currentQuestion.questionType} />
            </div>

            <h2 className="text-lg sm:text-xl font-medium text-brand-ink leading-relaxed">
              {currentQuestion.prompt}
            </h2>

            <div className="space-y-2">
              <textarea
                rows={9}
                value={primaryDraft}
                onChange={(e) =>
                  setDrafts((prev) => ({
                    ...prev,
                    [`q_${currentQuestion.id}`]: e.target.value,
                  }))
                }
                onPaste={(e) => {
                  const pastedLen =
                    e.clipboardData?.getData("text")?.length || 0;
                  recordIntegrityEvent(
                    "paste",
                    `Pasted ${pastedLen} characters into Question ${
                      currentIndex + 1
                    }`
                  );
                }}
                placeholder="Write a clear, structured response explaining your reasoning, approach, and trade-offs..."
                className="w-full px-4 py-3 rounded-xl bg-brand-ivory/40 border border-brand-sage text-brand-ink text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand-eucalyptus/40 focus:border-brand-eucalyptus"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-muted tabular-nums">
                <span>{primaryWords} words</span>
                <span>{lastSavedText}</span>
              </div>
            </div>

            {/* Adaptive Follow-Up Section */}
            {canCheckFollowUp && (
              <div className="pt-2 border-t border-brand-pale flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-brand-muted">
                  Once your answer is written, check if a brief clarifying
                  follow-up question applies.
                </p>
                <button
                  type="button"
                  onClick={handleCheckFollowUp}
                  disabled={checkingFollowUp || primaryWords < 5}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-pale/70 text-brand-slate border border-brand-sage text-xs font-medium hover:bg-brand-pale transition-colors disabled:opacity-50"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" />
                  {checkingFollowUp
                    ? "Evaluating Response..."
                    : "Save & Check Follow-up"}
                </button>
              </div>
            )}

            {activeFollowUp && (
              <div className="pt-5 border-t border-brand-pale space-y-3">
                <div className="text-xs font-semibold text-brand-eucalyptus">
                  Adaptive Follow-Up Question
                </div>
                <p className="text-sm font-medium text-brand-slate">
                  {activeFollowUp.followUpPrompt}
                </p>
                <textarea
                  rows={4}
                  value={drafts[`followup_${activeFollowUp.id}`] || ""}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      [`followup_${activeFollowUp.id}`]: e.target.value,
                    }))
                  }
                  onPaste={(e) => {
                    const pastedLen =
                      e.clipboardData?.getData("text")?.length || 0;
                    recordIntegrityEvent(
                      "paste",
                      `Pasted ${pastedLen} characters into follow-up for Question ${
                        currentIndex + 1
                      }`
                    );
                  }}
                  placeholder="Write your brief follow-up response..."
                  className="w-full px-4 py-3 rounded-xl bg-brand-ivory/40 border border-brand-sage text-brand-ink text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand-eucalyptus/40"
                />
              </div>
            )}

            {/* Bottom Action Bar */}
            <div className="pt-4 border-t border-brand-pale flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentIndex === 0 || saving}
                  onClick={() => goToQuestion(currentIndex - 1)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-brand-sage text-brand-slate text-xs font-medium hover:bg-brand-pale/40 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveCurrentResponses()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-pale/70 text-brand-slate border border-brand-sage text-xs font-medium hover:bg-brand-pale disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? "Saving..." : "Save Response"}
                </button>
              </div>

              {currentIndex < totalQuestions - 1 ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => goToQuestion(currentIndex + 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-slate text-white text-xs font-medium hover:bg-brand-slate/90"
                >
                  Next Question
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-eucalyptus text-white text-xs font-medium hover:bg-brand-eucalyptus/90"
                >
                  Review &amp; Submit
                  <Send className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Submit Confirmation Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-brand-ink/40 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white border border-brand-sage rounded-xl p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-semibold text-brand-slate">
              Submit Written Interview?
            </h3>
            <p className="text-sm text-brand-ink leading-relaxed">
              You have completed{" "}
              <strong className="font-mono tabular-nums">
                {answeredCount} of {totalQuestions}
              </strong>{" "}
              primary questions. Once submitted, your responses are finalized and
              cannot be edited.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                disabled={submitting}
                className="px-4 py-2 rounded-lg border border-brand-sage text-xs font-medium text-brand-slate hover:bg-brand-pale/40"
              >
                Continue Writing
              </button>
              <button
                type="button"
                onClick={handleSubmitInterview}
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-brand-eucalyptus text-white text-xs font-medium hover:bg-brand-eucalyptus/90 disabled:opacity-50"
              >
                {submitting ? "Submitting..." : "Confirm & Submit"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
