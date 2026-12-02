import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { signInWithPopup } from "firebase/auth";
import { ShieldCheck, FileText, BarChart3, ArrowRight } from "lucide-react";
import { BrandLogo } from "../components/BrandLogo.tsx";
import { apiRequest, setAuthToken } from "../lib/api.ts";
import { auth, googleAuthProvider } from "../lib/firebase.ts";
import type { AiStatus, Recruiter } from "../lib/types.ts";

interface Props {
  onAuthSuccess: (recruiter: Recruiter, aiStatus: AiStatus) => void;
}

export function AuthPage({ onAuthSuccess }: Props) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [fullName, setFullName] = useState("");
  const [organization, setOrganization] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [candidateCode, setCandidateCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo =
    (location.state as { from?: string } | null)?.from || "/dashboard";

  async function handleGoogleSignIn() {
    setError("");
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      setAuthToken(null);
      const data = await apiRequest<{
        recruiter: Recruiter;
        aiStatus: AiStatus;
      }>("/api/auth/me", {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      onAuthSuccess(data.recruiter, data.aiStatus);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Google sign-in failed."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const endpoint =
        mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login"
          ? { email, password }
          : { fullName, organization, email, password };
      const data = await apiRequest<{
        token: string;
        recruiter: Recruiter;
        aiStatus: AiStatus;
      }>(
        endpoint,
        {
          method: "POST",
          body: JSON.stringify(payload),
        },
        false
      );
      setAuthToken(data.token);
      onAuthSuccess(data.recruiter, data.aiStatus);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  function handleOpenCandidateLink(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = candidateCode.trim();
    if (!trimmed) return;
    const code = trimmed.includes("/i/")
      ? trimmed.split("/i/").pop()?.trim() || trimmed
      : trimmed;
    navigate(`/i/${code}`);
  }

  return (
    <div className="min-h-screen bg-brand-ivory flex flex-col lg:flex-row items-stretch">
      {/* Left Narrative Panel */}
      <div className="lg:w-1/2 bg-brand-slate text-white p-8 sm:p-12 lg:p-16 flex flex-col justify-between">
        <BrandLogo light />

        <div className="my-12 max-w-lg space-y-6">
          <p className="text-xs font-medium tracking-wide text-brand-pale/80">
            Structured Written Assessment Platform
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold leading-tight tracking-tight text-white">
            Evaluate real knowledge and reasoning beyond resume keywords.
          </h1>
          <p className="text-brand-pale/85 text-sm sm:text-base leading-relaxed">
            SkillVal empowers hiring teams to design role-calibrated written
            interviews, ask adaptive follow-up questions, observe session
            integrity signals transparently, and review evidence-backed
            evaluations.
          </p>

          <div className="space-y-4 pt-4 border-t border-white/15">
            <div className="flex items-start gap-3">
              <FileText className="w-5 h-5 text-brand-sage shrink-0 mt-0.5" />
              <div className="text-sm text-brand-pale/90">
                <strong className="text-white">Adaptive Written Interviews:</strong>{" "}
                Tailored technical and competency questions with focused
                follow-up probes.
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-brand-sage shrink-0 mt-0.5" />
              <div className="text-sm text-brand-pale/90">
                <strong className="text-white">Transparent Integrity Signals:</strong>{" "}
                Consent-first monitoring of paste and tab visibility events for
                human review.
              </div>
            </div>
            <div className="flex items-start gap-3">
              <BarChart3 className="w-5 h-5 text-brand-sage shrink-0 mt-0.5" />
              <div className="text-sm text-brand-pale/90">
                <strong className="text-white">Rubric-Grounded Reports:</strong>{" "}
                Weighted competency scoring citing direct candidate answer
                evidence.
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-brand-pale/65">
          SkillVal — Written Assessment Workspace
        </p>
      </div>

      {/* Right Auth & Candidate Access Panel */}
      <div className="lg:w-1/2 flex flex-col items-center justify-center p-4 sm:p-8 lg:p-12 gap-6">
        <div className="w-full max-w-md bg-white border border-brand-sage/60 rounded-xl p-6 sm:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-semibold text-brand-slate">
              {mode === "login"
                ? "Recruiter Sign In"
                : "Create Recruiter Account"}
            </h2>
            <p className="text-sm text-brand-muted mt-1">
              {mode === "login"
                ? "Access your interviews, candidate evaluations, and reports."
                : "Set up your organization workspace in seconds."}
            </p>
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg bg-brand-pale/60 text-brand-slate border border-brand-sage font-medium text-sm hover:bg-brand-pale transition-colors disabled:opacity-50"
          >
            Continue with Google
          </button>

          <div className="relative my-5 flex items-center">
            <div className="flex-grow border-t border-brand-pale" />
            <span className="px-3 text-xs text-brand-muted">
              or with work email
            </span>
            <div className="flex-grow border-t border-brand-pale" />
          </div>

          <div className="flex rounded-lg bg-brand-ivory p-1 mb-5 border border-brand-sage/50">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
                mode === "login"
                  ? "bg-white text-brand-slate shadow-sm"
                  : "text-brand-muted hover:text-brand-slate"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors ${
                mode === "register"
                  ? "bg-white text-brand-slate shadow-sm"
                  : "text-brand-muted hover:text-brand-slate"
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-brand-terracotta/10 border border-brand-terracotta/30 text-brand-terracotta text-xs font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-brand-slate mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nadia Rahman"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm focus:outline-none focus:ring-2 focus:ring-brand-eucalyptus/40 focus:border-brand-eucalyptus"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-brand-slate mb-1.5">
                    Organization
                  </label>
                  <input
                    type="text"
                    required
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="Northstar Engineering"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm focus:outline-none focus:ring-2 focus:ring-brand-eucalyptus/40 focus:border-brand-eucalyptus"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-brand-slate mb-1.5">
                Work Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm focus:outline-none focus:ring-2 focus:ring-brand-eucalyptus/40 focus:border-brand-eucalyptus"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-brand-slate mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-brand-ink text-sm focus:outline-none focus:ring-2 focus:ring-brand-eucalyptus/40 focus:border-brand-eucalyptus"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-brand-slate text-white font-medium text-sm hover:bg-brand-slate/90 transition-colors disabled:opacity-50"
            >
              {loading
                ? "Please wait..."
                : mode === "login"
                  ? "Sign In to Workspace"
                  : "Create Recruiter Account"}
            </button>
          </form>
        </div>

        {/* Candidate Quick Access */}
        <div className="w-full max-w-md bg-white border border-brand-sage/60 rounded-xl p-5">
          <p className="text-xs font-semibold text-brand-slate mb-2">
            Are you a candidate with an interview code?
          </p>
          <form
            onSubmit={handleOpenCandidateLink}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={candidateCode}
              onChange={(e) => setCandidateCode(e.target.value)}
              placeholder="Enter code (e.g., sv-a1b2c3d4e5)"
              className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-white border border-brand-sage text-sm text-brand-ink focus:outline-none focus:ring-2 focus:ring-brand-eucalyptus/40"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-brand-eucalyptus text-white text-sm font-medium hover:bg-brand-eucalyptus/90 transition-colors whitespace-nowrap shrink-0"
            >
              Open <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
