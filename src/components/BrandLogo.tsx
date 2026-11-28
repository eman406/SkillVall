export function BrandLogo({
  light = false,
  compact = false,
}: {
  light?: boolean;
  compact?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 select-none whitespace-nowrap shrink-0">
      <div
        className={`w-10 h-10 rounded-lg flex items-center justify-center overflow-hidden border ${
          light
            ? "bg-white border-white/25"
            : "bg-white border-brand-sage/60"
        }`}
      >
        <img
          src="/assets/aistudio/Minimal_Teal_S-V_Emblem_5f70a76a.png"
          alt="SkillVal emblem"
          className="w-8 h-8 object-contain"
        />
      </div>
      {!compact && (
        <div>
          <div
            className={`font-semibold text-base leading-tight tracking-tight ${
              light ? "text-white" : "text-brand-slate"
            }`}
          >
            SkillVal
          </div>
          <div
            className={`text-[11px] tracking-wide ${
              light ? "text-brand-pale/80" : "text-brand-eucalyptus"
            }`}
          >
            Skill Beyond Words
          </div>
        </div>
      )}
    </div>
  );
}
