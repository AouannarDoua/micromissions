import { expect, it } from "vitest";
import { coverSpec } from "./cover";

it.each([
  ["Instagram et génération de contenu publicitaire","social"],
  ["Site web vitrine pour agence événementielle","web"],
  ["Tableau de bord des ventes","data"],
  ["Système GraphRAG pour assistant conversationnel web","network"],
  ["Système de vidéosurveillance intelligent sur embarqué","vision"],
  ["","brief"],
])("illustrates %s from its description",(description,theme)=>{
  const mission={title:"Projet",description};
  expect(coverSpec(mission).theme).toBe(theme);
  expect(coverSpec(mission)).toEqual(coverSpec({...mission}));
});

it("retains a supplied cover and rejects invalid protocols",()=>{
  expect(coverSpec({title:"Projet",cover_url:"https://example.org/a.jpg"}).url).toBe("https://example.org/a.jpg");
  expect(coverSpec({title:"Projet",cover_url:"javascript:alert(1)"}).url).toBeUndefined();
});
