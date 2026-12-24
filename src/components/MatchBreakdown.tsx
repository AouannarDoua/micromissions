import type { MatchPart } from "@/lib/recommendation";

/** Visualisation du score : une barre par critère, compétences en commun / manquantes, gains possibles. */
export function MatchBreakdown({
  parts,
  score,
  common,
  missing,
  boosts,
  compact = false,
}: {
  parts: MatchPart[];
  score: number;
  common: string[];
  missing: string[];
  boosts?: { name: string; gain: number }[];
  compact?: boolean;
}) {
  return (
    <div className={`breakdown${compact ? " compact" : ""}`}>
      <div className="grid gap-1">
        {parts.map((p) => (
          <div key={p.key} className="bd-row">
            <span className="bd-label">{p.label}</span>
            <span className="bd-bar" role="img" aria-label={`${p.label} : ${p.points} sur ${p.max}`}>
              <span className={`bd-fill ${p.key}`} style={{ width: `${p.max ? Math.min(100,(p.points / p.max) * 100) : 0}%` }} />
            </span>
            <span className="bd-pts mono">{String(p.points).replace(".", ",")} / {p.max}</span>
          </div>
        ))}
        <div className="bd-row bd-total">
          <span className="bd-label">Total</span>
          <span />
          <span className="bd-pts mono">{score} / 100</span>
        </div>
      </div>
      {(common.length > 0 || missing.length > 0) && (
        <div className="flex flex-wrap gap-1">
          {common.map((c) => <span key={c} className="bd-chip ok">✓ {c}</span>)}
          {missing.map((c) => <span key={c} className="bd-chip miss">{c}</span>)}
        </div>
      )}
      {boosts && boosts.length > 0 && (
        <p className="small" style={{ color: "var(--teal)" }}>
          <b>Pour progresser :</b> {boosts.slice(0, 2).map((b) => `ajoute ${b.name} (+${b.gain} pts)`).join(" · ")}
        </p>
      )}
    </div>
  );
}
