import { Info } from "lucide-react";

export function IntegrityDisclaimer() {
  return (
    <div className="rounded-xl bg-brand-ivory border border-brand-sage/80 p-4 flex gap-3 items-start">
      <Info className="w-5 h-5 text-brand-slate shrink-0 mt-0.5" />
      <p className="text-xs leading-relaxed text-brand-ink">
        <strong className="text-brand-slate">Human Review Required:</strong>{" "}
        Integrity indicators record session-level browser events (such as pasting
        into an answer field, switching away from the interview tab, or exiting
        fullscreen). These indicators do not automatically classify a candidate
        as dishonest—legitimate explanations include using assistive tools,
        drafting in an accessible editor, or accidental focus changes. Always
        review signals in context alongside the candidate&apos;s written answers.
      </p>
    </div>
  );
}
