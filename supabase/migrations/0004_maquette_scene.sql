-- MicroMissions · 0004 : maquette visuelle (côté PME) et scène animée (côté étudiant)
-- À exécuter dans le SQL Editor de Supabase APRÈS 0003_matching_v2.sql.
-- Les deux colonnes sont facultatives : sans elles, l'application affiche la scène de secours
-- et masque la maquette.

-- Spécification JSON de la maquette (validée par Zod côté serveur, jamais du HTML)
alter table missions add column if not exists mockup jsonb;

-- Script JSON de la scène animée (4 à 6 plans), écrit par Gemini après la publication
alter table missions add column if not exists scene jsonb;
