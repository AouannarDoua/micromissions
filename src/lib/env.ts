/** Lecture paresseuse des variables d'environnement : l'erreur est claire si une clé manque. */
function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variable d'environnement manquante : ${name} (voir .env.example)`);
  return v;
}

export const env = {
  supabaseUrl: () => required("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseAnonKey: () => required("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  supabaseServiceKey: () => required("SUPABASE_SERVICE_ROLE_KEY"),
  siteUrl: () => process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  geminiModel: () => process.env.GEMINI_MODEL ?? "gemini-flash-latest",
  geminiFallbackModel: () => process.env.GEMINI_FALLBACK_MODEL ?? "gemini-flash-lite-latest",
  embeddingModel: () => process.env.GEMINI_EMBEDDING_MODEL ?? "gemini-embedding-001",
  /** Modèle Gemini de synthèse vocale (voix des scènes). */
  ttsModel: () => process.env.GEMINI_TTS_MODEL ?? "gemini-2.5-flash-preview-tts",
  mistralModel: () => process.env.MISTRAL_MODEL ?? "mistral-small-latest",
  hasGemini: () => Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY),
  hasMistral: () => Boolean(process.env.MISTRAL_API_KEY),
  resendKey: () => process.env.RESEND_API_KEY,
  emailFrom: () => process.env.EMAIL_FROM ?? "MicroMissions <onboarding@resend.dev>",
  cronSecret: () => process.env.CRON_SECRET,
};
