"use client";

import { useEffect, useRef, useState } from "react";

type Result = { status: string; error?: { message?: string } };
type Payment = { mount: () => void; confirm: () => Promise<Result> };
type Yp = (key: string, options: { locale: string }) => { elements: (o: { token: string; container: string }) => Payment };

export function PayForm({ publicKey, token }: { publicKey: string; token: string }) {
  const payment = useRef<Payment | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const start = () => {
      const yp = (window as unknown as { yp?: Yp }).yp;
      if (!yp || payment.current) return;
      payment.current = yp(publicKey, { locale: "fr" }).elements({ token, container: "#yc-card" });
      payment.current.mount();
    };
    if ((window as unknown as { yp?: Yp }).yp) return start();
    const script = document.createElement("script");
    script.src = "https://youcanpay.com/yp.js";
    script.onload = start;
    script.onerror = () => setMessage("Impossible de charger YouCan Pay.");
    document.body.appendChild(script);
  }, [publicKey, token]);

  async function pay() {
    if (!payment.current) return;
    setBusy(true);
    const result = await payment.current.confirm();
    if (result.status === "succeeded") {
      setMessage("Paiement accepté. Les crédits arrivent après la confirmation de YouCan Pay.");
    } else {
      setMessage(result.error?.message ?? "Paiement refusé.");
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2">
      <div id="yc-card" />
      <button type="button" className="btn teal sm" onClick={pay} disabled={busy}>Payer</button>
      {message && <p className="notice info">{message}</p>}
    </div>
  );
}
