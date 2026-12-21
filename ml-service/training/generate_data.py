from pathlib import Path
import numpy as np
import pandas as pd

SEED = 42
N = 5000
rng = np.random.default_rng(SEED)

# Types et durées confirmés dans Supabase
MISSION_TYPES = {
    "logo": 5,
    "landing_page": 7,
    "analyse_donnees": 6,
    "traduction": 3,
    "community_management": 14,
    "maquette_ui": 6,
    "redaction_web": 4,
    "solution_ia": 10
}

LEVELS = {
    "debutant": 0,
    "confirme": 1,
    "expert": 2
}
# Types et niveaux des missions
mission_type = rng.choice(list(MISSION_TYPES), N)

default_days = np.array([
    MISSION_TYPES[m] for m in mission_type
])

mission_level = rng.choice(
    list(LEVELS), N, p=[0.45, 0.40, 0.15]
)

mission_level_num = np.array([
    LEVELS[l] for l in mission_level
])

# Durée prévue
duration_days = np.clip(
    np.round(default_days * rng.uniform(0.6, 1.6, N)),
    1, 60
).astype(int)

# Nombre de livrables
deliverables_count = rng.integers(1, 9, N)

# Historique étudiant fictif
previous_missions = np.clip(
    rng.negative_binomial(2, 0.45, N), 0, 30
)

# Simulation du score selon la progression
score = np.clip(
    previous_missions * rng.uniform(4, 12, N),
    0, 100
).astype(int)

student_level = np.where(
    score >= 75, 2,
    np.where(score >= 40, 1, 0)
)

# Écart de niveau
level_gap = mission_level_num - student_level

# Le matching actuel exclut un écart de deux niveaux
# On conserve uniquement les couples admissibles.
valid = level_gap < 2

# Compétences compatibles
skill_coverage = np.round(
    rng.beta(4, 2, N), 2
)

# Disponibilité et charge de travail
availability_days = rng.integers(1, 31, N)

active_missions = np.clip(
    rng.poisson(1.2, N), 0, 5
)

# Historique de retard fictif
late_history = rng.binomial(
    previous_missions, 0.25
)

previous_late_rate = np.divide(
    late_history,
    previous_missions,
    out=np.full(N, np.nan),
    where=previous_missions > 0
)
# Effet hypothétique des compétences
skill_effect = 0.9 * (1 - skill_coverage)

# Effet de la charge de travail
workload_effect = 0.10 * active_missions

# Effet de la difficulté
level_effect = 0.18 * np.maximum(level_gap, 0)

# Effet du nombre de livrables
deliverables_effect = 0.06 * (deliverables_count - 3)

# Effet de la disponibilité
availability_effect = 0.25 * np.maximum(
    0, 1 - availability_days / duration_days
)

# Effet de l'expérience
experience_effect = -0.07 * np.log1p(
    previous_missions
)

# Imprévus et variabilité individuelle
noise = rng.normal(0, 0.25, N)

# Durée réelle simulée
actual_days = default_days * (
    0.55
    + skill_effect
    + workload_effect
    + level_effect
    + deliverables_effect
    + availability_effect
    + experience_effect
    + noise
)

actual_days = np.maximum(
    1, np.round(actual_days)
).astype(int)

# Variable cible
is_late = (actual_days > duration_days).astype(int)
df = pd.DataFrame({
    "mission_type": mission_type,
    "mission_level": mission_level,
    "duration_days": duration_days,
    "default_days": default_days,
    "deliverables_count": deliverables_count,
    "skill_coverage": skill_coverage,
    "availability_days": availability_days,
    "previous_missions": previous_missions,
    "active_missions": active_missions,
    "level_gap": level_gap,
    "previous_late_rate": previous_late_rate,
    "actual_days": actual_days,
    "is_late": is_late
})

# Respect du filtre du matching actuel
df = df.loc[valid].reset_index(drop=True)

# Identification de la provenance
df["data_source"] = "synthetic"

# Sauvegarde locale
output = (
    Path(__file__).resolve().parents[1]
    / "data"
    / "synthetic_missions.csv"
)

output.parent.mkdir(exist_ok=True)

df.to_csv(output, index=False)

print("Dataset genere avec succes")
print("Dimensions :", df.shape)

print("\nPremieres observations :")
print(df.head())

print("\nDistribution des classes :")
print(df["is_late"].value_counts())

print("\nPourcentage des classes :")
print(df["is_late"].value_counts(normalize=True) * 100)

print("\nFichier :", output)