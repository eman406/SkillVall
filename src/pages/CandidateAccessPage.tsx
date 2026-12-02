import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Clock, FileText, ShieldCheck, ArrowRight } from "lucide-react";
import { BrandLogo } from "../components/BrandLogo.tsx";
import { apiRequest } from "../lib/api.ts";

interface PublicInterview {
  id: number;
  interviewMode?: "written" | "voice" | "video";
  title: string;
  jobDescription: string;
  interviewRequirements?: string;
  requiredSkills: string[];
  experienceLevel: string;
  questionDifficulty?: string;
  randomizeQuestions?: boolean;
  questionCount: number;
  actualQuestionCount: number;
  hasTimeLimit?: boolean;
  durationMinutes: number;
  deadline: string | null;
  status: "draft" | "published" | "completed";
  requireFullscreen: boolean;
  allowFollowUps: boolean;
  instructions: string;
  organization: string;
}

export function CandidateAccessPage() {
  const { code } = useParams();
  const navigate = useNavigate();

  const [interview, setInterview] = useState<PublicInterview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [currentRole, setCurrentRole] = useState("");
  const [yearsExperience, setYearsExperience] = useState("");
  const [linkedinOrPortfolio, setLinkedinOrPortfolio] = useState("");
  const [consent, setConsent] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    apiRequest<{ interview: PublicInterview }>(
      `/api/candidate/interview/${code}`,
      {},
      false
    )
      .then((res) => setInterview(res.interview))
      .catch((e) => setLoadError(e.message))
      .finally(() => setLoading(false));
  }, [code]);

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    if (!consent) {
      setFormError(
        "Please acknowledge the written interview integrity notice before continuing."
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        sessionToken: string;
        status: string;
        resumed: boolean;
      }>(
        `/api/candidate/interview/${code}/register`,
        {
          method: "POST",
          body: JSON.stringify({
            fullName,
            email,
            phone: phone || undefined,
            currentRole: currentRole || undefined,
            yearsExperience: yearsExperience ? Number(yearsExperience) : null,
            linkedinOrPortfolio: linkedinOrPortfolio || undefined,
            integrityConsentAccepted: true,
          }),
        },
        false
      );
      navigate(`/session/${res.sessionToken}`);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to register for assessment"
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-brand-ivory flex items-center justify-center p-6 text-sm text-brand-muted">
        Loading interview details...
      </div>
    );
  }

  if (loadError || !interview) {
    return (
      <div className="min-h-screen bg-brand-ivory flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-brand-sage/60 rounded-xl p-8 text-center space-y-4">
          <div className="flex justify-center">
            <BrandLogo />
          </div>
          <h1 className="text-lg font-semibold text-brand-slate">
            Interview Unavailable
          </h1>
          <p className="text-sm text-brand-muted">
            {loadError || "This interview link could not be found."}
          </p>
        </div>
      </div>
    );
  }

  const isClosed =
    interview.status !== "published" ||
    (interview.deadline && new Date() > new Date(interview.deadline));

  return (
    <div className="min-h-screen bg-brand-ivory py-10 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <BrandLogo />
          <span className="text-xs font-medium text-brand-muted">
            {interview.organization}
          </span>
        </div>

        {/* Welcome & Assessment Details */}
        <div className="bg-white border border-brand-sage/60 rounded-xl p-6 sm:p-8 space-y-5">
          <div>
            <p className="text-xs font-semibold text-brand-eucalyptus">
              Written Competency Assessment
            </p>
            <h1 className="text-2xl sm:text-3xl font-semibold text-brand-slate mt-1">
              {interview.title}
            </h1>
            <div className="flex flex-wrap items-center gap-3 text-xs text-brand-muted mt-3 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-brand-slate" />
                {interview.actualQuestionCount || interview.questionCount}{" "}
                written questions
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-brand-slate" />
                {interview.hasTimeLimit === false
                  ? "Untimed"
                  : `${interview.durationMinutes} minutes`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">
                {interview.experienceLevel} level
              </span>
              {interview.deadline && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Deadline: {new Date(interview.deadline).toLocaleString()}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-brand-pale space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-brand-slate">
              Role Overview
            </h2>
            <p className="text-sm text-brand-ink leading-relaxed whitespace-pre-line">
              {interview.jobDescription}
            </p>
            {interview.interviewRequirements && (
              <div className="pt-1">
                <h3 className="text-xs font-semibold text-brand-slate mb-1">
                  Assessment Focus &amp; Requirements
                </h3>
                <p className="text-sm text-brand-ink leading-relaxed whitespace-pre-line">
                  {interview.interviewRequirements}
                </p>
              </div>
            )}
            <p className="text-xs text-brand-eucalyptus">
              Focus areas: {interview.requiredSkills.join(" · ")}
            </p>
          </div>

          <div className="pt-4 border-t border-brand-pale space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-brand-slate">
              Candidate Instructions
            </h2>
            <p className="text-sm text-brand-ink leading-relaxed">
              {interview.instructions}
            </p>
          </div>

          {/* Transparent Integrity Notice */}
          <div className="rounded-xl bg-brand-ivory border border-brand-sage/80 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-brand-slate">
              <ShieldCheck className="w-4 h-4 text-brand-eucalyptus shrink-0" />
              Written Interview Integrity Notice
            </div>
            <p className="text-xs text-brand-ink leading-relaxed">
              During the active written interview session, SkillVal records
              only session-scoped browser indicators: copy and paste actions,
              browser tab visibility changes, window focus loss, session start
              and submission timestamps
              {interview.requireFullscreen
                ? ", and fullscreen entry/exit transitions."
                : "."}{" "}
              SkillVal never accesses unrelated browser tabs, passwords, local
              files, camera, microphone, or external applications. Recorded
              indicators are provided strictly as neutral context for human
              recruiter review.
            </p>
          </div>
        </div>

        {/* Registration Form */}
        {isClosed ? (
          <div className="bg-white border border-brand-terracotta/40 rounded-xl p-6 text-center space-y-2">
            <h2 className="text-base font-semibold text-brand-terracotta">
              Assessments Closed
            </h2>
            <p className="text-sm text-brand-muted">
              This written interview is no longer accepting new submissions.
            </p>
          </div>
        ) : (
          <form
            onSubmit={handleRegister}
            className="bg-white border border-brand-sage/60 rounded-xl p-6 sm:p-8 space-y-5"
          >
            <div>
              <h2 className="text-lg font-semibold text-brand-slate">
                Candidate Registration
              </h2>
              <p className="text-xs text-brand-muted mt-0.5">
                Enter your details to proceed to the interview start screen.
                Already started with your email? Entering the same email resumes
                your active session.
              </p>
            </div>

            {formError && (
              <div className="p-3.5 rounded-lg bg-brand-terracotta/10 border border-brand-terracotta/30 text-xs font-medium text-brand-terracotta">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-brand-slate mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-sm text-brand-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-brand-slate mb-1.5">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="alex@example.com"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-sm text-brand-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-brand-slate mb-1.5">
                  Current Role (Optional)
                </label>
                <input
                  type="text"
                  value={currentRole}
                  onChange={(e) => setCurrentRole(e.target.value)}
                  placeholder="Backend Developer"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-sm text-brand-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-brand-slate mb-1.5">
                  Years of Experience (Optional)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={yearsExperience}
                  onChange={(e) => setYearsExperience(e.target.value)}
                  placeholder="2"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-sm text-brand-ink font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-brand-slate mb-1.5">
                  Phone Number (Optional)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 555 0140"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-sm text-brand-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-brand-slate mb-1.5">
                  LinkedIn or Portfolio URL (Optional)
                </label>
                <input
                  type="url"
                  value={linkedinOrPortfolio}
                  onChange={(e) => setLinkedinOrPortfolio(e.target.value)}
                  placeholder="https://github.com/username"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-sm text-brand-ink"
                />
              </div>
            </div>

            <label className="flex items-start gap-3 text-xs text-brand-ink cursor-pointer pt-2">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 rounded border-brand-sage text-brand-eucalyptus"
              />
              <span>
                I understand and acknowledge that this written interview records
                session-scoped integrity indicators (copy and paste actions,
                tab visibility changes, window focus loss, session timestamps
                {interview.requireFullscreen
                  ? ", and fullscreen exit/entry events"
                  : ""}
                ) strictly for human recruiter review, and I commit to writing
                my responses independently.
              </span>
            </label>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-brand-slate text-white text-sm font-medium hover:bg-brand-slate/90 transition-colors disabled:opacity-50"
              >
                {submitting ? "Preparing Session..." : "Continue to Start Screen"}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
