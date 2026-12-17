import { z } from "zod";

/** Texte brut court : aucune balise possible, le rendu se fait toujours par React. */
export const plainText = (max: number) =>
  z
    .string()
    .max(max)
    .refine((s) => !/[<>]/.test(s), { message: "Texte brut uniquement : les caractères < et > sont interdits." });

/** Coupe proprement un texte et retire les chevrons (utilisé par les contenus de secours). */
export function clip(s: string, max: number): string {
  const t = s.replace(/[<>]/g, "").replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}
