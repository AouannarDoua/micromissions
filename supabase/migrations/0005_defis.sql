-- MicroMissions · 0005 : Reel jouable (mini-défis), scores démontrés et matching des talents
-- À exécuter dans le SQL Editor de Supabase APRÈS 0004_maquette_scene.sql.

-- ---------- Défis ----------
-- La bonne réponse est dans cette table : aucune policy de lecture n'est créée, donc le navigateur
-- ne peut pas la lire. Tout passe par les actions serveur (clé service).
create table if not exists challenges (
  id uuid primary key default gen_random_uuid(),
  slug text unique,                                   -- identifiant lisible, facultatif
  mission_id uuid references missions (id) on delete set null,
  skill_id text not null references skills (id),
  domain text not null check (domain in ('design', 'developpement', 'marketing', 'data', 'redaction')),
  kind text not null check (kind in ('vote', 'quiz', 'bug', 'graphique')),
  difficulty skill_level not null default 'debutant',
  teaser text not null,                               -- visible avant de commencer
  prompt text not null,
  content jsonb not null default '{}',                -- visuels, langage du code ou données du graphique
  options text[] not null,                            -- pour un bug : les lignes de code
  correct_index int not null,
  explanation text not null,
  duration_seconds int not null default 25 check (duration_seconds between 20 and 30),
  status text not null default 'actif' check (status in ('a_valider', 'actif', 'retire')),
  created_at timestamptz not null default now(),
  check (cardinality(options) between 2 and 10),
  check (correct_index >= 0 and correct_index < cardinality(options))
);
create index if not exists challenges_status_idx on challenges (status);
create index if not exists challenges_mission_idx on challenges (mission_id);

-- Une seule tentative par étudiant et par défi. started_at est posé par le serveur : c'est lui qui chronomètre.
create table if not exists challenge_attempts (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references challenges (id) on delete cascade,
  student_id uuid not null references student_profiles (user_id) on delete cascade,
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  choice int,                                         -- null = temps écoulé
  correct boolean not null default false,
  points int not null default 0 check (points between 0 and 100),
  response_ms int,
  unique (challenge_id, student_id)
);
create index if not exists challenge_attempts_student_idx on challenge_attempts (student_id);

-- Score démontré, par domaine et par compétence. Recalculé après chaque réponse.
create table if not exists student_scores (
  student_id uuid not null references student_profiles (user_id) on delete cascade,
  scope text not null check (scope in ('domaine', 'competence')),
  key text not null,
  score int not null check (score between 0 and 100),
  attempts int not null,
  correct int not null,
  avg_ms int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (student_id, scope, key)
);
create index if not exists student_scores_rank_idx on student_scores (scope, key, score desc);

-- Invitations envoyées par une PME à un talent recommandé
create table if not exists mission_invitations (
  mission_id uuid not null references missions (id) on delete cascade,
  student_id uuid not null references student_profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (mission_id, student_id)
);

-- L'étudiant peut refuser d'apparaître dans les recommandations faites aux PME.
alter table student_profiles add column if not exists recommandable boolean not null default true;

-- Statistiques anonymes des AUTRES participants
create or replace function challenge_stats(cid uuid, me uuid) returns jsonb
language sql stable set search_path = public as $$
  with a as (
    select choice, correct, response_ms from challenge_attempts
    where challenge_id = cid and student_id <> me and answered_at is not null
  )
  select jsonb_build_object(
    'participants', (select count(*) from a),
    'correct', (select count(*) from a where correct),
    'avg_ms', (select coalesce(round(avg(response_ms)), 0) from a),
    'counts', (select coalesce(jsonb_object_agg(choice, n), '{}'::jsonb)
               from (select choice, count(*) as n from a where choice is not null group by choice) t)
  );
$$;

-- ---------- Sécurité ----------
alter table challenges enable row level security;
alter table challenge_attempts enable row level security;
alter table student_scores enable row level security;
alter table mission_invitations enable row level security;

drop policy if exists "tentatives perso" on challenge_attempts;
create policy "tentatives perso" on challenge_attempts for select to authenticated using (student_id = auth.uid() or is_admin());
drop policy if exists "scores perso" on student_scores;
create policy "scores perso" on student_scores for select to authenticated using (student_id = auth.uid() or is_admin());
drop policy if exists "invitations visibles" on mission_invitations;
create policy "invitations visibles" on mission_invitations for select to authenticated
  using (student_id = auth.uid() or is_admin() or exists (select 1 from missions m where m.id = mission_id and m.company_id = auth.uid()));

revoke all on challenges, challenge_attempts, student_scores, mission_invitations from anon, authenticated;
grant select on challenge_attempts, student_scores, mission_invitations to authenticated;
grant all on challenges, challenge_attempts, student_scores, mission_invitations to service_role;
revoke execute on function challenge_stats(uuid, uuid) from public, anon, authenticated;
grant execute on function challenge_stats(uuid, uuid) to service_role;
