/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars */
/** Prestataire de paiement pour l'achat de crédits.
 *
 * Deux implémentations :
 * - SimulatedCreditProvider : tests et développement (pas de réseau).
 * - YouCanPayProvider : production/sandbox YouCan Pay (clés dans .env seulement).
 */
import { createServiceClient } from "@/lib/supabase/server";

export interface CreditPaymentProvider {
  name: string;
  /** Crée une commande de paiement et retourne l'URL de paiement à présenter à l'utilisateur. */
  createOrder(userId: string, credits: number, priceMad: number): Promise<{ orderId: string; payUrl: string }>;
  /** Vérifie un webhook entrant et retourne { orderId, credits, paid } si le paiement est confirmé. */
  verifyWebhook(payload: any, headers: Record<string, string>): Promise<{ orderId: string; credits: number; paid: boolean } | null>;
}

/* -------------------------------------------------------------------------- */
/* Prestataire simulé (tests / développement)                                 */
/* -------------------------------------------------------------------------- */

export class SimulatedCreditProvider implements CreditPaymentProvider {
  name = "simule";
  private db = createServiceClient();

  async createOrder(userId: string, credits: number, priceMad: number) {
    const orderId = `sim_${crypto.randomUUID()}`;
    // Pas de réseau : l'URL de "paiement" est une page locale qui confirme immédiatement.
    const payUrl = `/paiement/simule/${orderId}`;
    await this.db.from("credit_orders").insert({
      id: orderId,
      user_id: userId,
      credits,
      price_mad: priceMad,
      status: "en_attente",
    });
    return { orderId, payUrl };
  }

  async verifyWebhook() {
    return null; // le simulateur confirme via la page locale, pas de webhook
  }
}

/* -------------------------------------------------------------------------- */
/* YouCan Pay (sandbox uniquement pour le pilote)                             */
/* -------------------------------------------------------------------------- */

export class YouCanPayProvider implements CreditPaymentProvider {
  name = "youcan";
  private baseUrl: string;
  private publicKey: string;
  private secretKey: string;

  constructor() {
    this.baseUrl = process.env.YOUCAN_BASE_URL ?? "https://youcanpay.com/sandbox/api";
    this.publicKey = process.env.YOUCAN_PUBLIC_KEY ?? "";
    this.secretKey = process.env.YOUCAN_SECRET_KEY ?? "";
  }

  async createOrder(userId: string, credits: number, priceMad: number) {
    if (!this.publicKey || !this.secretKey) {
      throw new Error("Clés YouCan Pay non configurées (YOUCAN_PUBLIC_KEY / YOUCAN_SECRET_KEY).");
    }
    const orderId = `yc_${crypto.randomUUID()}`;
    const db = createServiceClient();
    await db.from("credit_orders").insert({
      id: orderId,
      user_id: userId,
      credits,
      price_mad: priceMad,
      status: "en_attente",
    });
    const amountCents = Math.round(priceMad * 100);
    const resp = await fetch(`${this.baseUrl}/tokenize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${Buffer.from(this.secretKey + ":").toString("base64")}`,
      },
      body: JSON.stringify({
        pri_key: this.secretKey,
        amount: amountCents,
        currency: "MAD",
        order_id: orderId,
      }),
    });
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`YouCan Pay tokenize échoué (${resp.status}): ${text}`);
    }
    const data = await resp.json();
    const token = data?.token?.id ?? data?.id;
    if (!token) throw new Error("YouCan Pay n'a pas retourné de token.");
    const payUrl = `https://youcanpay.com/sandbox/pay?token=${token}`;
    return { orderId, payUrl };
  }

  async verifyWebhook(payload: any, headers: Record<string, string>): ReturnType<CreditPaymentProvider["verifyWebhook"]> {
    // TODO : vérifier la signature YouCan Pay une fois le mécanisme documenté.
    // À ce stade, aucun mécanisme de signature n'est documenté publiquement.
    throw new Error("Vérification de signature YouCan Pay non implémentée : mécanisme de signature non documenté.");
  }
}

/* -------------------------------------------------------------------------- */
/* Choix du prestataire                                                       */
/* -------------------------------------------------------------------------- */

export function creditPaymentProvider(): CreditPaymentProvider {
  if (process.env.YOUCAN_SECRET_KEY) return new YouCanPayProvider();
  return new SimulatedCreditProvider();
}
