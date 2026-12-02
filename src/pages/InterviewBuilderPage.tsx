import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Wand2,
  Plus,
  Trash2,
  Save,
  Send,
  Copy,
  Check,
  AlertCircle,
  FileText,
  Mic,
  Video,
  RefreshCw,
  ExternalLink,
} from "lucide-react";
import { apiRequest } from "../lib/api.ts";
import { StatusBadge } from "../components/StatusBadge.tsx";
import type {
  AiStatus,
  Interview,
  InterviewQuestion,
  RubricWeights,
} from "../lib/types.ts";

export function InterviewBuilderPage({ aiStatus }: { aiStatus: AiStatus }) {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();

  const [interview, setInterview] = useState<Interview | null>(null);
  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);

  const [title, setTitle] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [interviewRequirements, setInterviewRequirements] = useState("");
  const [skillsInput, setSkillsInput] = useState("");
  const [experienceLevel, setExperienceLevel] = useState<
    "junior" | "mid" | "senior" | "lead"
  >("mid");
  const [questionDifficulty, setQuestionDifficulty] = useState<
    "foundational" | "standard" | "challenging"
  >("standard");
  const [scenarioPreference, setScenarioPreference] = useState<
    "scenario_focused" | "balanced"
  >("scenario_focused");
  const [randomizeQuestions, setRandomizeQuestions] = useState(false);
  const [questionCount, setQuestionCount] = useState(5);
  const [hasTimeLimit, setHasTimeLimit] = useState(true);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [deadline, setDeadline] = useState("");
  const [requireFullscreen, setRequireFullscreen] = useState(false);
  const [allowFollowUps, setAllowFollowUps] = useState(true);
  const [instructions, setInstructions] = useState(
    "Read each question carefully and write clear, thorough responses in your own words. Explain your reasoning, trade-offs, and practical experience where relevant."
  );
  const [rubricWeights, setRubricWeights] = useState<RubricWeights>({
    technicalAccuracy: 40,
    relevance: 25,
    completeness: 20,
    conceptualUnderstanding: 15,
  });

  const [newQType, setNewQType] = useState<"technical" | "competency">(
    "technical"
  );
  const [newQPrompt, setNewQPrompt] = useState("");
  const [newQSkill, setNewQSkill] = useState("");
  const [newQCriteria, setNewQCriteria] = useState("");

  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [varyingQuestionId, setVaryingQuestionId] = useState<number | null>(
    null
  );
  const [publishing, setPublishing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [offerDemoFallback, setOfferDemoFallback] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    apiRequest<{
      interview: Interview;
      questions: InterviewQuestion[];
    }>(`/api/interviews/${id}`)
      .then((res) => {
        setInterview(res.interview);
        setQuestions(res.questions);
        setTitle(res.interview.title);
        setJobDescription(res.interview.jobDescription);
        setInterviewRequirements(res.interview.interviewRequirements || "");
        setSkillsInput(res.interview.requiredSkills.join(", "));
        setExperienceLevel(res.interview.experienceLevel);
        setQuestionDifficulty(res.interview.questionDifficulty || "standard");
        setScenarioPreference(
          res.interview.scenarioPreference || "scenario_focused"
        );
        setRandomizeQuestions(Boolean(res.interview.randomizeQuestions));
        setQuestionCount(res.interview.questionCount);
        setHasTimeLimit(res.interview.hasTimeLimit ?? true);
        setDurationMinutes(res.interview.durationMinutes);
        setDeadline(
          res.interview.deadline ? res.interview.deadline.slice(0, 16) : ""
        );
        setRequireFullscreen(res.interview.requireFullscreen);
        setAllowFollowUps(res.interview.allowFollowUps);
        setInstructions(res.interview.instructions);
        setRubricWeights(res.interview.rubricWeights);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  const rubricSum =
    rubricWeights.technicalAccuracy +
    rubricWeights.relevance +
    rubricWeights.completeness +
    rubricWeights.conceptualUnderstanding;

  async function saveDetails(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setError("");
    setMessage("");
    if (rubricSum !== 100) {
      setError("Evaluation rubric weights must sum to exactly 100%.");
      return null;
    }

    const skills = skillsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (skills.length === 0) {
      setError("Enter at least one required skill (comma-separated).");
      return null;
    }

    setSaving(true);
    try {
      const payload = {
        interviewMode: "written" as const,
        title,
        jobDescription,
        interviewRequirements,
        requiredSkills: skills,
        experienceLevel,
        questionDifficulty,
        scenarioPreference,
        randomizeQuestions,
        questionCount: Number(questionCount),
        hasTimeLimit,
        durationMinutes: Number(durationMinutes),
        deadline: deadline ? new Date(deadline).toISOString() : null,
        requireFullscreen,
        allowFollowUps,
        rubricWeights,
        instructions,
      };

      if (isNew) {
        const res = await apiRequest<{ interview: Interview }>(
          "/api/interviews",
          {
            method: "POST",
            body: JSON.stringify(payload),
          }
        );
        navigate(`/interviews/${res.interview.id}`, { replace: true });
        return res.interview;
      } else {
        const res = await apiRequest<{ interview: Interview }>(
          `/api/interviews/${id}`,
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          }
        );
        setInterview(res.interview);
        setMessage("Written interview configuration saved.");
        return res.interview;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save interview");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerateQuestions(useDemoMode = false) {
    if (!id) return;
    setError("");
    setMessage("");
    setOfferDemoFallback(false);
    setGenerating(true);
    try {
      await saveDetails();
      const res = await apiRequest<{
        questions: InterviewQuestion[];
        aiMode: "live_ai" | "demo_mode";
      }>(`/api/interviews/${id}/generate-questions`, {
        method: "POST",
        body: JSON.stringify({
          replaceExisting: true,
          useDemoMode,
          variationSeed:
            questions.length > 0 ? new Date().toISOString() : undefined,
        }),
      });
      setQuestions(res.questions);
      setMessage(
        res.aiMode === "demo_mode"
          ? "Generated scenario-based sample questions in Demo Mode. Review and customize them below."
          : "Generated scenario-based written interview questions. Review and edit any question below."
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Generation failed";
      setError(msg);
      setOfferDemoFallback(true);
    } finally {
      setGenerating(false);
    }
  }

  async function handleGenerateQuestionVariation(
    qId: number,
    useDemoMode = false
  ) {
    if (!id) return;
    setError("");
    setMessage("");
    setVaryingQuestionId(qId);
    try {
      const res = await apiRequest<{
        question: InterviewQuestion;
        aiMode: "live_ai" | "demo_mode";
      }>(`/api/interviews/${id}/questions/${qId}/variation`, {
        method: "POST",
        body: JSON.stringify({ useDemoMode }),
      });
      setQuestions((prev) =>
        prev.map((item) => (item.id === qId ? res.question : item))
      );
      setMessage(
        res.aiMode === "demo_mode"
          ? "Updated question with an alternative Demo Mode scenario."
          : "Generated an alternative scenario-based question variation."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to generate question variation"
      );
    } finally {
      setVaryingQuestionId(null);
    }
  }

  async function handleUpdateQuestion(
    qId: number,
    patch: Partial<InterviewQuestion>
  ) {
    if (!id) return;
    setQuestions((prev) =>
      prev.map((q) => (q.id === qId ? { ...q, ...patch } : q))
    );
    try {
      await apiRequest(`/api/interviews/${id}/questions/${qId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update question"
      );
    }
  }

  async function handleDeleteQuestion(qId: number) {
    if (!id) return;
    try {
      await apiRequest(`/api/interviews/${id}/questions/${qId}`, {
        method: "DELETE",
      });
      setQuestions((prev) => prev.filter((q) => q.id !== qId));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete question"
      );
    }
  }

  async function handleAddCustomQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!id) return;
    setError("");
    try {
      const res = await apiRequest<{ question: InterviewQuestion }>(
        `/api/interviews/${id}/questions`,
        {
          method: "POST",
          body: JSON.stringify({
            questionType: newQType,
            prompt: newQPrompt,
            skillTag: newQSkill,
            expectedCriteria: newQCriteria,
          }),
        }
      );
      setQuestions((prev) => [...prev, res.question]);
      setNewQPrompt("");
      setNewQSkill("");
      setNewQCriteria("");
      setMessage("Custom question added to interview.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add question");
    }
  }

  async function handlePublish() {
    if (!id) return;
    setPublishing(true);
    setError("");
    try {
      const res = await apiRequest<{ interview: Interview }>(
        `/api/interviews/${id}/publish`,
        { method: "POST" }
      );
      setInterview(res.interview);
      setMessage("Interview published. Candidate invitation link is ready.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Publish failed");
    } finally {
      setPublishing(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6 max-w-5xl">
        <div className="h-8 w-64 bg-brand-pale/60 rounded animate-pulse" />
        <div className="h-44 bg-white border border-brand-sage/50 rounded-xl animate-pulse" />
        <div className="h-80 bg-white border border-brand-sage/50 rounded-xl animate-pulse" />
      </div>
    );
  }

  const inviteUrl = interview
    ? `${window.location.origin}/i/${interview.uniqueCode}`
    : "";

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold text-brand-slate tracking-tight">
              {isNew
                ? "Create New Interview"
                : interview?.title || "Interview"}
            </h1>
            {interview && <StatusBadge value={interview.status} />}
          </div>
          <p className="text-sm text-brand-muted mt-1">
            Configure role details, generate written questions, and publish a
            candidate invitation link.
          </p>
        </div>

        {interview && interview.status === "draft" && (
          <button
            type="button"
            onClick={handlePublish}
            disabled={publishing || questions.length === 0}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-brand-eucalyptus text-white font-medium text-sm hover:bg-brand-eucalyptus/90 transition-colors duration-150 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            {publishing ? "Publishing..." : "Publish Interview"}
          </button>
        )}
      </div>

      {interview && interview.status === "published" && (
        <div className="bg-white border border-brand-eucalyptus/60 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-brand-eucalyptus">
              Published · Candidate Invitation Link · Code{" "}
              <span className="font-mono text-brand-slate">
                {interview.uniqueCode}
              </span>
            </p>
            <p className="text-sm font-mono text-brand-ink break-all mt-1">
              {inviteUrl}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={`/i/${interview.uniqueCode}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-brand-pale/70 text-brand-slate border border-brand-sage text-xs font-medium hover:bg-brand-pale transition-colors whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Preview
            </a>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(inviteUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-slate text-white text-xs font-medium hover:bg-brand-slate/90 transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Invite Link
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-brand-terracotta/10 border border-brand-terracotta/30 text-brand-terracotta text-sm space-y-2.5">
          <p>{error}</p>
          {offerDemoFallback && (
            <button
              type="button"
              onClick={() => handleGenerateQuestions(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white border border-brand-sage text-brand-slate text-xs font-medium hover:bg-brand-ivory transition-colors"
            >
              Use Demo Mode Question Templates Instead
            </button>
          )}
        </div>
      )}

      {message && (
        <div className="p-3.5 rounded-xl bg-brand-pale border border-brand-eucalyptus/40 text-brand-slate text-sm">
          {message}
        </div>
      )}

      {/* 01. Interview Mode Selection */}
      <section className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-pale pb-3">
          <div>
            <h2 className="text-base font-semibold text-brand-slate">
              01. Interview Mode
            </h2>
            <p className="text-xs text-brand-muted mt-0.5">
              Written Interview is operational in this release; Voice and Video
              modes are planned for future releases.
            </p>
          </div>
          <span className="text-xs font-medium text-brand-eucalyptus">
            Active Mode: Written Interview
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Written Interview */}
          <div className="rounded-xl border-2 border-brand-eucalyptus bg-brand-pale/25 p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="w-8 h-8 rounded-lg bg-brand-slate text-white flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </span>
                <span className="text-xs font-semibold text-brand-eucalyptus">
                  Operational
                </span>
              </div>
              <h3 className="text-sm font-semibold text-brand-slate">
                Written Interview
              </h3>
              <p className="text-xs text-brand-ink leading-relaxed">
                Candidates answer scenario-based questions by typing structured
                written responses with rubric scoring and browser session
                indicators.
              </p>
            </div>
            <div className="pt-2 border-t border-brand-sage/50 text-xs font-medium text-brand-slate flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-brand-eucalyptus" />
              Selected for this interview
            </div>
          </div>

          {/* Voice Interview */}
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="rounded-xl border border-brand-sage/60 bg-brand-ivory/60 p-4 flex flex-col justify-between gap-3 text-left opacity-75 cursor-not-allowed"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="w-8 h-8 rounded-lg bg-brand-pale text-brand-muted flex items-center justify-center">
                  <Mic className="w-4 h-4" />
                </span>
                <span className="text-xs font-medium text-brand-muted">
                  Coming Soon
                </span>
              </div>
              <h3 className="text-sm font-semibold text-brand-slate">
                Voice Interview
              </h3>
              <p className="text-xs text-brand-muted leading-relaxed">
                Spoken response capture and audio evaluation are planned for a
                future release.
              </p>
            </div>
            <div className="pt-2 border-t border-brand-pale text-xs text-brand-muted">
              Unavailable in current release
            </div>
          </button>

          {/* Video Interview */}
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="rounded-xl border border-brand-sage/60 bg-brand-ivory/60 p-4 flex flex-col justify-between gap-3 text-left opacity-75 cursor-not-allowed"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="w-8 h-8 rounded-lg bg-brand-pale text-brand-muted flex items-center justify-center">
                  <Video className="w-4 h-4" />
                </span>
                <span className="text-xs font-medium text-brand-muted">
                  Coming Soon
                </span>
              </div>
              <h3 className="text-sm font-semibold text-brand-slate">
                Video Interview
              </h3>
              <p className="text-xs text-brand-muted leading-relaxed">
                Recorded video sessions and visual assessment features are not
                available in this written-first release.
              </p>
            </div>
            <div className="pt-2 border-t border-brand-pale text-xs text-brand-muted">
              Unavailable in current release
            </div>
          </button>
        </div>
      </section>

      {/* 02. Role Specification Form */}
      <form
        onSubmit={saveDetails}
        className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-5"
      >
        <h2 className="text-base font-semibold text-brand-slate border-b border-brand-pale pb-3">
          02. Role Specification, Requirements &amp; Rubric
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-brand-slate mb-1.5">
              Job Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Full-Stack Software Engineer"
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-brand-slate mb-1.5">
              Experience Level
            </label>
            <select
              value={experienceLevel}
              onChange={(e) =>
                setExperienceLevel(
                  e.target.value as "junior" | "mid" | "senior" | "lead"
                )
              }
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm"
            >
              <option value="junior">Junior / Entry-Level</option>
              <option value="mid">Mid-Level</option>
              <option value="senior">Senior</option>
              <option value="lead">Lead / Principal</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-brand-slate mb-1.5">
            Job Description
          </label>
          <textarea
            rows={4}
            required
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Describe core responsibilities, system context, and role expectations..."
            className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-brand-slate mb-1.5">
            Interview Requirements (Optional)
          </label>
          <textarea
            rows={3}
            value={interviewRequirements}
            onChange={(e) => setInterviewRequirements(e.target.value)}
            placeholder="Specify key competencies, trade-offs, or real scenarios candidates should demonstrate..."
            className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-brand-slate mb-1.5">
            Required Skills (comma-separated)
          </label>
          <input
            type="text"
            required
            value={skillsInput}
            onChange={(e) => setSkillsInput(e.target.value)}
            placeholder="TypeScript, React, PostgreSQL, API Security"
            className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-brand-slate mb-1.5">
              Number of Questions
            </label>
            <input
              type="number"
              min={1}
              max={12}
              value={questionCount}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-brand-slate mb-1.5">
              Question Difficulty
            </label>
            <select
              value={questionDifficulty}
              onChange={(e) =>
                setQuestionDifficulty(
                  e.target.value as "foundational" | "standard" | "challenging"
                )
              }
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm"
            >
              <option value="foundational">Foundational</option>
              <option value="standard">Standard Applied</option>
              <option value="challenging">Challenging / Deep Dive</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-brand-slate mb-1.5">
              Scenario Preference
            </label>
            <select
              value={scenarioPreference}
              onChange={(e) =>
                setScenarioPreference(
                  e.target.value as "scenario_focused" | "balanced"
                )
              }
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm"
            >
              <option value="scenario_focused">
                Scenario-Focused (Applied)
              </option>
              <option value="balanced">Balanced (Scenario + Concept)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-brand-slate mb-1.5">
              Submission Deadline (Optional)
            </label>
            <input
              type="datetime-local"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
          <div>
            <label className="flex items-center gap-2 text-xs font-semibold text-brand-slate mb-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={hasTimeLimit}
                onChange={(e) => setHasTimeLimit(e.target.checked)}
                className="rounded border-brand-sage text-brand-eucalyptus"
              />
              Enforce Interview Time Limit (Minutes)
            </label>
            <input
              type="number"
              min={5}
              max={180}
              disabled={!hasTimeLimit}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm font-mono tabular-nums disabled:bg-brand-ivory disabled:text-brand-muted"
            />
          </div>
          <div className="text-xs text-brand-muted pb-2">
            {hasTimeLimit
              ? `Candidates will see a ${durationMinutes}-minute session countdown timer.`
              : "Untimed mode: candidates can complete questions without a countdown timer."}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-brand-slate mb-1.5">
            Candidate Instructions
          </label>
          <textarea
            rows={2}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
          <label className="flex items-center gap-2.5 text-sm text-brand-ink cursor-pointer">
            <input
              type="checkbox"
              checked={allowFollowUps}
              onChange={(e) => setAllowFollowUps(e.target.checked)}
              className="rounded border-brand-sage text-brand-eucalyptus"
            />
            Adaptive AI follow-ups (max 2)
          </label>
          <label className="flex items-center gap-2.5 text-sm text-brand-ink cursor-pointer">
            <input
              type="checkbox"
              checked={randomizeQuestions}
              onChange={(e) => setRandomizeQuestions(e.target.checked)}
              className="rounded border-brand-sage text-brand-eucalyptus"
            />
            Randomize question order per candidate
          </label>
          <label className="flex items-center gap-2.5 text-sm text-brand-ink cursor-pointer">
            <input
              type="checkbox"
              checked={requireFullscreen}
              onChange={(e) => setRequireFullscreen(e.target.checked)}
              className="rounded border-brand-sage text-brand-eucalyptus"
            />
            Prompt fullscreen mode
          </label>
        </div>

        {/* Rubric Weights */}
        <div className="pt-5 border-t border-brand-pale space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-brand-slate">
              Evaluation Rubric Weights (Must Total 100%)
            </span>
            <span
              className={`text-xs font-semibold font-mono tabular-nums ${
                rubricSum === 100
                  ? "text-brand-eucalyptus"
                  : "text-brand-terracotta"
              }`}
            >
              Total: {rubricSum}%
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(
              [
                ["technicalAccuracy", "Technical Accuracy %"],
                ["relevance", "Relevance %"],
                ["completeness", "Completeness %"],
                ["conceptualUnderstanding", "Conceptual %"],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="text-xs text-brand-muted block mb-1">
                  {label}
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={rubricWeights[key]}
                  onChange={(e) =>
                    setRubricWeights({
                      ...rubricWeights,
                      [key]: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-white border border-brand-sage text-sm font-mono tabular-nums"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-brand-slate text-white text-sm font-medium hover:bg-brand-slate/90 transition-colors duration-150 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Save className="w-4 h-4" />
            {saving
              ? "Saving..."
              : isNew
                ? "Save Draft & Continue to Questions"
                : "Save Changes"}
          </button>
        </div>
      </form>

      {/* 03. Question Management */}
      {!isNew && (
        <section className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-brand-pale pb-4">
            <div>
              <h2 className="text-base font-semibold text-brand-slate">
                03. Written Interview Questions ({questions.length})
              </h2>
              <p className="text-xs text-brand-muted mt-0.5">
                Generate tailored questions with AI, request alternative
                scenarios, edit prompts inline, or add your own custom
                questions.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleGenerateQuestions(false)}
              disabled={generating}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-brand-eucalyptus text-white text-sm font-medium hover:bg-brand-eucalyptus/90 transition-colors duration-150 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Wand2 className="w-4 h-4" />
              {generating
                ? "Generating Questions..."
                : questions.length > 0
                  ? "Regenerate Questions"
                  : "Generate AI Questions"}
            </button>
          </div>

          {!aiStatus.aiConfigured && (
            <div className="rounded-lg bg-brand-ivory border border-brand-sage p-3.5 text-xs text-brand-slate flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  Live AI key is not active in environment secrets. You can add
                  custom questions below or generate sample templates.
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleGenerateQuestions(true)}
                disabled={generating}
                className="px-3 py-1.5 rounded-md bg-white border border-brand-sage text-xs font-medium text-brand-slate hover:bg-brand-pale/40 whitespace-nowrap shrink-0"
              >
                Generate Sample Templates
              </button>
            </div>
          )}

          {questions.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm text-brand-muted">
                No questions added yet. Click{" "}
                <strong className="text-brand-slate">
                  Generate AI Questions
                </strong>{" "}
                above or add a custom question below.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-brand-pale">
              {questions.map((q, idx) => (
                <div key={q.id} className="py-5 first:pt-0 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-xs font-semibold text-brand-slate font-mono tabular-nums">
                        Question {idx + 1}
                      </span>
                      <select
                        value={q.questionType}
                        onChange={(e) =>
                          handleUpdateQuestion(q.id, {
                            questionType: e.target.value as
                              | "technical"
                              | "competency",
                          })
                        }
                        className="text-xs px-2.5 py-1 rounded-md border border-brand-sage bg-white text-brand-slate"
                      >
                        <option value="technical">Technical</option>
                        <option value="competency">Competency</option>
                      </select>
                      <input
                        type="text"
                        value={q.skillTag}
                        onChange={(e) =>
                          handleUpdateQuestion(q.id, {
                            skillTag: e.target.value,
                          })
                        }
                        className="text-xs px-2.5 py-1 rounded-md border border-brand-sage bg-white text-brand-slate"
                        aria-label="Skill tag"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={varyingQuestionId === q.id}
                        onClick={() =>
                          handleGenerateQuestionVariation(
                            q.id,
                            !aiStatus.aiConfigured
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-brand-ivory border border-brand-sage text-xs font-medium text-brand-slate hover:bg-brand-pale/50 disabled:opacity-50 whitespace-nowrap shrink-0"
                        title="Generate an alternative scenario variation"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            varyingQuestionId === q.id ? "animate-spin" : ""
                          }`}
                        />
                        {varyingQuestionId === q.id
                          ? "Generating..."
                          : "New Variation"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteQuestion(q.id)}
                        className="text-brand-terracotta hover:bg-brand-terracotta/10 p-1.5 rounded-lg transition-colors"
                        title="Delete question"
                        aria-label={`Delete Question ${idx + 1}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-brand-muted block mb-1">
                      Question Prompt
                    </label>
                    <textarea
                      rows={3}
                      value={q.prompt}
                      onChange={(e) =>
                        handleUpdateQuestion(q.id, { prompt: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-medium text-brand-muted block mb-1">
                      Expected Assessment Criteria (Recruiter &amp; AI Rubric
                      Only)
                    </label>
                    <input
                      type="text"
                      value={q.expectedCriteria}
                      onChange={(e) =>
                        handleUpdateQuestion(q.id, {
                          expectedCriteria: e.target.value,
                        })
                      }
                      className="w-full px-3.5 py-2 rounded-lg bg-brand-ivory/50 border border-brand-sage text-brand-ink text-sm"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Add Custom Question */}
          <form
            onSubmit={handleAddCustomQuestion}
            className="pt-5 border-t border-brand-pale space-y-3"
          >
            <h3 className="text-sm font-semibold text-brand-slate">
              Add Custom Question
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={newQType}
                onChange={(e) =>
                  setNewQType(e.target.value as "technical" | "competency")
                }
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-sm"
              >
                <option value="technical">Technical Question</option>
                <option value="competency">Competency Question</option>
              </select>
              <input
                type="text"
                required
                value={newQSkill}
                onChange={(e) => setNewQSkill(e.target.value)}
                placeholder="Skill tag (e.g., Database Indexing)"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-sm"
              />
            </div>
            <textarea
              rows={2}
              required
              value={newQPrompt}
              onChange={(e) => setNewQPrompt(e.target.value)}
              placeholder="Write your custom interview question..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-sm"
            />
            <input
              type="text"
              required
              value={newQCriteria}
              onChange={(e) => setNewQCriteria(e.target.value)}
              placeholder="Expected evaluation criteria (what a strong answer covers)..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-pale/70 text-brand-slate border border-brand-sage text-sm font-medium hover:bg-brand-pale transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add Question
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
