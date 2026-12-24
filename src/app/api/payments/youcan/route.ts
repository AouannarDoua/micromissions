import { createServiceClient } from "@/lib/supabase/server";
import { validSignature } from "@/lib/youcan";

export async function POST(request: Request) {
  const raw = await request.text();
  const secret = process.env.YOUCAN_SECRET_KEY ?? "";
  if (!validSignature(raw, request.headers.get("x-youcanpay-signature") ?? "", secret)) {
    console.error("Webhook YouCan : signature refusée");
    return new Response("signature invalide", { status: 401 });
  }
  const event = JSON.parse(raw);
  console.log("Webhook YouCan reçu :", event.event_name);
  if (event.event_name !== "transaction.paid" || event.sandbox !== true) return new Response("ignoré");

  const tx = event.payload?.transaction;
  const db = createServiceClient();
  const { data: order } = await db
    .from("credit_orders")
    .select("id, user_id, credits, price_mad")
    .eq("id", String(tx?.order_id ?? ""))
    .eq("provider", "youcan")
    .maybeSingle();
  if (!order) return new Response("commande inconnue", { status: 404 });

  const cents = order.price_mad * 100;
  const sameAmount = (Number(tx.amount) === cents && tx.currency === "MAD") || (Number(tx.base_amount) === cents && tx.base_currency === "MAD");
  if (!sameAmount) {
    console.error("Webhook YouCan : montant différent", tx.amount, tx.currency);
    return new Response("montant invalide", { status: 400 });
  }
  // add_credits ne crédite qu'une fois par commande, même si le webhook est rejoué.
  const { error } = await db.rpc("add_credits", { p_user_id: order.user_id, p_amount: order.credits, p_order_ref: order.id });
  if (error) return new Response("erreur", { status: 500 });
  await db.from("credit_orders").update({ status: "payee", updated_at: new Date().toISOString() }).eq("id", order.id);
  return new Response("ok");
}
