"use client";

import { useFormStatus } from "react-dom";

/** Bouton d'envoi désactivé pendant une action longue, pour éviter les doubles envois. */
export function SubmitButton({ children, pending, className }: { children: React.ReactNode; pending: string; className: string }) {
  const { pending: busy } = useFormStatus();
  return <button className={className} disabled={busy}>{busy ? pending : children}</button>;
}
