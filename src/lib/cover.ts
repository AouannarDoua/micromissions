export type CoverInput = {
  title: string; summary?: string; description?: string; cover_url?: string | null; image_url?: string | null;
};
const topics = [
  ["vision", /camera|vision par ordinateur|computer vision|videosurveillance|photograph|detection d.objets|كاميرا/],
  ["network", /graphrag|\brag\b|chatbot|llm|assistant (intelligent|conversationnel)|langchain|intelligence artificielle|machine learning|\bia\b|ذكاء/],
  ["social", /instagram|facebook|tiktok|marketing|publicit|reseaux sociaux|social media|campagne|community management|تسويق/],
  ["data", /tableau de bord|dashboard|data |donnees|pandas|sql|excel|power bi|ventes|statistiq|بيانات/],
  ["web", /site web|vitrine|wordpress|html|react|application|api\b|developpement|logiciel|cloud|devops|موقع/],
  ["art", /logo|identite visuelle|design|figma|illustration|graphisme|canva|تصميم/],
  ["robot", /robot|arduino|capteur|iot|mecatronique|embarque/],
  ["media", /video|montage|film|reel|podcast/],
] as const;

export function coverSpec(m:CoverInput) {
  const fields=[m.title,m.summary,m.description].map(s=>(s||"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase());
  const theme=fields.map(s=>topics.find(([,pattern])=>pattern.test(s))?.[0]).find(Boolean)??"brief";
  let seed=0;
  for(const ch of fields.join("|")) seed=(Math.imul(31,seed)+ch.charCodeAt(0))>>>0;
  const url=[m.cover_url,m.image_url].find(v=>v && /^(https:\/\/[^/]|\/(?![\/\\]))/i.test(v));
  return {theme,seed,url} as const;
}
