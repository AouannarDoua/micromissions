-- MicroMissions · 0005 : bucket des voix Gemini TTS des scènes animées
-- À exécuter dans le SQL Editor de Supabase APRÈS 0004_maquette_scene.sql.
-- Aucune table de l'application n'est modifiée : les URLs audio sont rangées dans
-- le JSON existant missions.scene (champ facultatif "audio" de chaque plan).
-- Sans ce bucket, l'envoi échoue proprement et la voix du navigateur prend le relais.
--
-- Équivalent sans SQL : Storage → New bucket → nom « scene-audio », cocher « Public bucket »,
-- limite 5 MB, type MIME autorisé audio/wav.

-- Bucket public en lecture : les fichiers ne contiennent que les répliques déjà visibles
-- par tout étudiant connecté (missions publiées).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('scene-audio', 'scene-audio', true, 5242880, array['audio/wav'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Lecture publique des fichiers de ce bucket uniquement.
drop policy if exists "scene_audio_public_read" on storage.objects;
create policy "scene_audio_public_read" on storage.objects
  for select using (bucket_id = 'scene-audio');

-- Aucune politique insert/update/delete : seul le serveur écrit, avec la clé service
-- (SUPABASE_SERVICE_ROLE_KEY), après avoir vérifié que l'entreprise publie sa propre mission.
