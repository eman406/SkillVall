import { useState } from "react";
import { Save } from "lucide-react";
import { apiRequest } from "../lib/api.ts";
import type { AiStatus, Recruiter, RubricWeights } from "../lib/types.ts";

interface Props {
  recruiter: Recruiter;
  aiStatus: AiStatus;
  onUpdate: (recruiter: Recruiter) => void;
}

export function SettingsPage({ recruiter, aiStatus, onUpdate }: Props) {
  const [fullName, setFullName] = useState(recruiter.fullName);
  const [organization, setOrganization] = useState(recruiter.organization);
  const [weights, setWeights] = useState<RubricWeights>(
    recruiter.defaultRubricWeights
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const total =
    weights.technicalAccuracy +
    weights.relevance +
    weights.completeness +
    weights.conceptualUnderstanding;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    if (total !== 100) {
      setError("Default rubric weights must sum to 100%.");
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest<{ recruiter: Recruiter }>(
        "/api/auth/settings",
        {
          method: "PATCH",
          body: JSON.stringify({
            fullName,
            organization,
            defaultRubricWeights: weights,
          }),
        }
      );
      onUpdate(res.recruiter);
      setMessage("Workspace settings updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold text-brand-slate tracking-tight">
          Workspace Settings
        </h1>
        <p className="text-sm text-brand-muted mt-1">
          Manage your recruiter profile and default assessment rubric weights.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-brand-terracotta/10 border border-brand-terracotta/30 text-sm text-brand-terracotta">
          {error}
        </div>
      )}
      {message && (
        <div className="p-3.5 rounded-xl bg-brand-pale border border-brand-eucalyptus/40 text-sm text-brand-slate">
          {message}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-brand-sage/60 rounded-xl p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-brand-slate mb-1.5">
              Full Name
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-sm"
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
              className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-brand-sage text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-brand-slate mb-1.5">
            Account Email
          </label>
          <input
            type="email"
            disabled
            value={recruiter.email}
            className="w-full px-3.5 py-2.5 rounded-lg bg-brand-ivory border border-brand-sage/60 text-sm text-brand-muted"
          />
        </div>

        <div className="pt-4 border-t border-brand-pale space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-brand-slate">
              Default Evaluation Rubric Weights
            </span>
            <span
              className={`text-xs font-mono tabular-nums font-semibold ${
                total === 100
                  ? "text-brand-eucalyptus"
                  : "text-brand-terracotta"
              }`}
            >
              Total: {total}%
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
                  value={weights[key]}
                  onChange={(e) =>
                    setWeights({ ...weights, [key]: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-white border border-brand-sage text-sm font-mono tabular-nums"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="pt-4 border-t border-brand-pale flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs text-brand-muted">
            AI Provider Status:{" "}
            {aiStatus.aiConfigured
              ? `Connected (${aiStatus.modelName})`
              : "Not configured in server environment secrets"}
          </span>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-brand-slate text-white text-sm font-medium hover:bg-brand-slate/90 transition-colors disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </form>
    </div>
  );
}
