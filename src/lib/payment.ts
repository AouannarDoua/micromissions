import { createServiceClient } from "@/lib/supabase/server";

/**
 * Interface de paiement. Le MVP utilise SimulatedPaymentProvider (séquestre fictif).
 * Pour passer en réel, implémenter cette interface avec CMI ou Payzone,
 * une fois le statut juridique des étudiants validé.
 */
export interface PaymentProvider {
  name: string;
  deposit(missionId: string, price: number, commission: number): Promise<void>;
  release(missionId: string, price: number, commission: number): Promise<void>;
  refund(missionId: string, amount: number): Promise<void>;
}

export class SimulatedPaymentProvider implements PaymentProvider {
  name = "simule";
  private db = createServiceClient();

  async deposit(missionId: string, price: number, commission: number) {
    await this.db.from("transactions").insert({ mission_id: missionId, type: "depot", amount: price + commission, provider: this.name });
  }
  async release(missionId: string, price: number, commission: number) {
    await this.db.from("transactions").insert([
      { mission_id: missionId, type: "liberation", amount: price, provider: this.name },
      { mission_id: missionId, type: "commission", amount: commission, commission, provider: this.name },
    ]);
  }
  async refund(missionId: string, amount: number) {
    await this.db.from("transactions").insert({ mission_id: missionId, type: "remboursement", amount, provider: this.name });
  }
}

export function paymentProvider(): PaymentProvider {
  return new SimulatedPaymentProvider();
}

export { agreedPrice, commissionOf } from "./pricing";
