import { Info } from "lucide-react";

export function IntegrityDisclaimer() {
  return (
    <div className="rounded-xl bg-brand-ivory border border-brand-sage/80 p-4 flex gap-3 items-start">
      <Info className="w-5 h-5 text-brand-slate shrink-0 mt-0.5" />
      <p className="text-xs leading-relaxed text-brand-ink">
        <strong className="text-brand-slate">Human Review Required:</strong>{" "}
        Integrity indicators record observable session-level browser events
        (such as copying or pasting text, switching browser tabs, losing window
        focus, or exiting fullscreen, alongside start and submission
        timestamps). They cannot observe external devices or activity outside
        the browser and never automatically label a candidate as dishonest—legitimate
        reasons include assistive tools, reference notes, or accidental focus
        changes. Review these signals strictly as context alongside the
        candidate&apos;s written responses.
      </p>
    </div>
  );
}
