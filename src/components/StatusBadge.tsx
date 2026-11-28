const STYLES: Record<string, string> = {
  draft: "bg-brand-ivory text-brand-slate border-brand-sage",
  published: "bg-brand-pale text-brand-slate border-brand-eucalyptus/60",
  completed: "bg-brand-eucalyptus/15 text-brand-eucalyptus border-brand-eucalyptus/40",
  registered: "bg-brand-ivory text-brand-muted border-brand-sage",
  in_progress: "bg-brand-pale text-brand-slate border-brand-sage",
  submitted: "bg-brand-eucalyptus/15 text-brand-slate border-brand-eucalyptus/40",
  evaluated: "bg-brand-slate text-white border-brand-slate",
  under_review: "bg-brand-ivory text-brand-slate border-brand-sage",
  shortlisted: "bg-brand-pale text-brand-slate border-brand-eucalyptus",
  selected: "bg-brand-eucalyptus text-white border-brand-eucalyptus",
  rejected: "bg-brand-terracotta/10 text-brand-terracotta border-brand-terracotta/30",
  technical: "bg-brand-slate/10 text-brand-slate border-brand-slate/25",
  competency: "bg-brand-eucalyptus/15 text-brand-eucalyptus border-brand-eucalyptus/30",
};

const LABELS: Record<string, string> = {
  draft: "Draft",
  published: "Published",
  completed: "Completed",
  registered: "Registered",
  in_progress: "In Progress",
  submitted: "Submitted",
  evaluated: "Evaluated",
  under_review: "Under Review",
  shortlisted: "Shortlisted",
  selected: "Selected",
  rejected: "Rejected",
  technical: "Technical",
  competency: "Competency",
};

export function StatusBadge({ value }: { value: string }) {
  const cls =
    STYLES[value] || "bg-brand-ivory text-brand-slate border-brand-sage";
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border whitespace-nowrap shrink-0 ${cls}`}
    >
      {LABELS[value] || value}
    </span>
  );
}
