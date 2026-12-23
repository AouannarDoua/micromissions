export interface MissionFeatures {
  mission_type: string;
  mission_level: string;
  duration_days: number;
  default_days: number;
  deliverables_count: number;
  skill_coverage: number;
  availability_days: number;
  previous_missions: number;
  active_missions: number;
  level_gap: number;
  previous_late_rate: number | null;
}

export interface Contribution {
  feature: string;
  label: string;
  value: string | number | null;
  contribution: number;
}

export interface RiskPrediction {
  probability_late: number;
  probability_on_time: number;
  reference_log_odds: number;
  reference_probability: number;
  reconstruction_exact: boolean;
  contribution_unit: string;
  contributions: Contribution[];
  warnings: string[];
  data_source: string;
  validated_on_real_data: boolean;
  notice: string;
}

async function mlRequest<T>(
  endpoint: string,
  body?: unknown
): Promise<T> {
  const baseUrl = process.env.ML_API_URL;

  if (!baseUrl) {
    throw new Error("ML_API_URL non configuree");
  }

  const response = await fetch(
    `${baseUrl}${endpoint}`,
    {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: body === undefined
        ? undefined
        : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    }
  );

  if (!response.ok) {
    throw new Error(
      `Erreur du service ML : ${response.status}`
    );
  }

  return response.json() as Promise<T>;
}

export function predictRisk(features: MissionFeatures) {
  return mlRequest<RiskPrediction>(
    "/predict",
    features
  );
}

export function simulateRisk(
  mission: MissionFeatures,
  changes: Partial<Pick<
    MissionFeatures,
    "duration_days" |
    "deliverables_count" |
    "active_missions" |
    "availability_days"
  >>
) {
  return mlRequest<{
    before: RiskPrediction;
    after: RiskPrediction;
    delta_probability: number;
    notice: string;
  }>("/simulate", { mission, changes });
}

export function getMLHealth() {
  return mlRequest("/health");
}

export function getMLMetrics() {
  return mlRequest("/metrics");
}

export function getGlobalExplanations() {
  return mlRequest("/global-explanations");
}