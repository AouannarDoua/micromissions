import { createHmac, timingSafeEqual } from "node:crypto";

/** Signature du webhook : HMAC-SHA256 (hex) du corps brut, avec la clé privée. */
export function validSignature(rawBody: string, signature: string, secret: string): boolean {
  if (!secret || !signature) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(rawBody).digest("hex"));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}
