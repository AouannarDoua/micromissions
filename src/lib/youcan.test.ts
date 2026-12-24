import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { validSignature } from "./youcan";

const body = '{"event_name":"transaction.paid"}';
const sign = createHmac("sha256", "secret").update(body).digest("hex");

describe("signature du webhook YouCan Pay", () => {
  it("accepte la bonne signature", () => expect(validSignature(body, sign, "secret")).toBe(true));
  it("refuse un corps modifié", () => expect(validSignature(body + " ", sign, "secret")).toBe(false));
  it("refuse une mauvaise clé ou une signature absente", () => {
    expect(validSignature(body, sign, "autre")).toBe(false);
    expect(validSignature(body, "", "secret")).toBe(false);
  });
});
