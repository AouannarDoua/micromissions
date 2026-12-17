import { describe, expect, it } from "vitest";
import { mockupResultSchema, mockupSpecSchema } from "./mockup";

const spec = {
  type: "site_vitrine",
  brandName: "Dar Zitoun",
  tagline: "Cuisine fassie depuis 1998",
  palette: { primary: "#8A3B12", secondary: "#E9C46A", background: "#FFF8EE", text: "#2B1B10", mood: "chaleureux, artisanal" },
  sections: [
    { kind: "hero", title: "Bienvenue", text: "Une table familiale au cœur de la médina.", items: [] },
    { kind: "menu", title: "La carte", text: "Nos plats du jour.", items: ["Pastilla", "Tajine"] },
  ],
};

describe("maquette : schéma", () => {
  it("accepte une spécification valide", () => {
    expect(mockupSpecSchema.safeParse(spec).success).toBe(true);
    expect(mockupResultSchema.safeParse({ needFr: "Un site pour mon restaurant.", spec }).success).toBe(true);
  });
  it("refuse le HTML dans n'importe quel texte", () => {
    expect(mockupSpecSchema.safeParse({ ...spec, brandName: "<b>Dar</b>" }).success).toBe(false);
    expect(mockupSpecSchema.safeParse({ ...spec, sections: [spec.sections[0], { ...spec.sections[1], items: ["<img src=x onerror=alert(1)>"] }] }).success).toBe(false);
    expect(mockupResultSchema.safeParse({ needFr: "<script>", spec }).success).toBe(false);
  });
  it("refuse une section ou un type hors liste", () => {
    expect(mockupSpecSchema.safeParse({ ...spec, sections: [spec.sections[0], { ...spec.sections[1], kind: "iframe" }] }).success).toBe(false);
    expect(mockupSpecSchema.safeParse({ ...spec, type: "jeu_video" }).success).toBe(false);
  });
  it("impose 2 à 7 sections", () => {
    expect(mockupSpecSchema.safeParse({ ...spec, sections: [spec.sections[0]] }).success).toBe(false);
    expect(mockupSpecSchema.safeParse({ ...spec, sections: Array(8).fill(spec.sections[0]) }).success).toBe(false);
  });
  it("refuse une couleur qui n'est pas #RRGGBB", () => {
    expect(mockupSpecSchema.safeParse({ ...spec, palette: { ...spec.palette, primary: "red" } }).success).toBe(false);
    expect(mockupSpecSchema.safeParse({ ...spec, palette: { ...spec.palette, primary: "url(javascript:x)" } }).success).toBe(false);
  });
});
