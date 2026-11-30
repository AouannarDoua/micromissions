import { STATUS_LABEL, type ApplicationStatus, type MissionStatus } from "@/lib/types";

export function Pill({ status }: { status: MissionStatus | ApplicationStatus }) {
  return <span className={`pill st-${status}`}>{STATUS_LABEL[status]}</span>;
}

/** Bandeau de retour d'une action (?ok=… ou ?error=… dans l'URL). */
export function Flash({ params }: { params: { ok?: string; error?: string } }) {
  if (params.error) return <p className="notice err" role="alert">{params.error}</p>;
  if (params.ok) return <p className="notice ok" role="status">{params.ok}</p>;
  return null;
}

export function SkillChip({ name, extra, miss }: { name: string; extra?: string; miss?: boolean }) {
  return (
    <span className={`skill${miss ? " miss" : ""}`}>
      {name}
      {extra && <i>{extra}</i>}
    </span>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="empty grid place-items-center gap-1">
      <b style={{ color: "var(--ink)", fontFamily: "var(--display)" }}>{title}</b>
      {children && <span className="small">{children}</span>}
    </div>
  );
}

export function Hidden({ name, value }: { name: string; value: string }) {
  return <input type="hidden" name={name} value={value} />;
}

export type SearchParams = Promise<{ ok?: string; error?: string; next?: string }>;
