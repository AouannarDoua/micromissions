-- MicroMissions v1.1 : temps réel, import de CV, Reels de missions
-- À exécuter dans le SQL Editor de Supabase APRÈS 0001_schema.sql.

-- CV de l'étudiant (fichier privé dans Supabase Storage)
alter table student_profiles add column if not exists cv_path text;
alter table student_profiles add column if not exists cv_imported_at timestamptz;

-- Script du Reel généré par l'IA à la publication
alter table missions add column if not exists reel jsonb;

-- Bucket privé pour les CV (PDF, 5 Mo max). Accès uniquement côté serveur (clé service).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cvs', 'cvs', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

-- Temps réel : les pages se mettent à jour sans recharger
do $$
declare t text;
begin
  foreach t in array array['missions', 'applications', 'notifications', 'messages', 'deliveries'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
