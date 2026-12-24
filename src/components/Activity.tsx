"use client";

import NextLink, { useLinkStatus } from "next/link";
import { createContext, useContext, useEffect, useState, type ComponentProps, type ReactNode, type Dispatch, type SetStateAction } from "react";
import { useFormStatus } from "react-dom";

const Activity = createContext<Dispatch<SetStateAction<number>> | null>(null);

export function ActivityProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const pending = count > 0;
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setVisible(true), 220);
    return () => {
      clearTimeout(timer);
      setVisible(false);
    };
  }, [pending]);

  return (
    <Activity.Provider value={setCount}>
      {children}
      {pending && visible && (
        <div className="mm-loading" role="status">
          <span className="sr-only">Chargement en cours…</span>
        </div>
      )}
    </Activity.Provider>
  );
}

// Each operation owns one count until completion, cancellation or unmount.
export function useActivity(pending: boolean) {
  const update = useContext(Activity);
  useEffect(() => {
    if (!pending || !update) return;
    update(n => n + 1);
    return () => update(n => n - 1);
  }, [pending, update]);
}

export function FormActivity() {
  useActivity(useFormStatus().pending);
  return null;
}

function LinkActivity() {
  useActivity(useLinkStatus().pending);
  return null;
}

export default function Link({ children, ...props }: ComponentProps<typeof NextLink>) {
  return <NextLink {...props}>{children}<LinkActivity /></NextLink>;
}
