-- MicroMissions : schéma v1 (PostgreSQL / Supabase)
-- Les lectures passent par RLS ; les écritures métier passent par les actions serveur
-- (clé service), après vérification du rôle et de la propriété dans le code.

create extension if not exists "pgcrypto";
create extension if not exists vector; -- pgvector, utilisé par la recommandation V2

-- ---------- Types ----------
create type user_role as enum ('etudiant', 'entreprise', 'admin');
create type skill_level as enum ('debutant', 'confirme', 'expert');
create type mission_status as enum ('brouillon', 'publiee', 'en_cours', 'livree', 'validee', 'annulee', 'en_litige');
create type application_status as enum ('envoyee', 'acceptee', 'refusee');
create type transaction_type as enum ('depot', 'liberation', 'commission', 'remboursement');

-- ---------- Comptes et profils ----------
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role user_role not null default 'etudiant',
  email text not null,
  full_name text not null default '',
  city text not null default '',
  consent_at timestamptz,
  created_at timestamptz not null default now()
);

create table student_profiles (
  user_id uuid primary key references profiles (id) on delete cascade,
  filiere text not null default '',
  etablissement text not null default '',
  bio text not null default '',
  portfolio_url text not null default '',
  availability_days int not null default 10 check (availability_days between 1 and 60),
  score int not null default 0 check (score between 0 and 100),
  missions_done int not null default 0,
  on_time int not null default 0,
  embedding vector(768) -- V2
);

create table company_profiles (
  user_id uuid primary key references profiles (id) on delete cascade,
  name text not null default '',
  sector text not null default '',
  size text not null default '',
  ice text not null default '',
  description text not null default '',
  verified boolean not null default false
);

-- ---------- Référentiels ----------
create table skills (
  id text primary key,           -- identifiant stable, ex. 'logo-design'
  name text not null,
  category text not null
);

create table student_skills (
  student_id uuid references student_profiles (user_id) on delete cascade,
  skill_id text references skills (id),
  level skill_level not null default 'debutant',
  primary key (student_id, skill_id)
);

create table mission_types (
  id text primary key,           -- ex. 'logo', 'landing_page'
  name text not null,
  default_days int not null default 5
);

create table price_grid (
  mission_type text references mission_types (id) on delete cascade,
  level skill_level not null,
  price_min int not null,
  price_max int not null check (price_max >= price_min),
  primary key (mission_type, level)
);

create table settings (
  key text primary key,
  value jsonb not null
);

-- ---------- Missions ----------
create table missions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references company_profiles (user_id) on delete cascade,
  mission_type text not null references mission_types (id),
  title text not null,
  summary text not null default '',
  description text not null default '',
  deliverables text[] not null default '{}',
  stack text[] not null default '{}',
  duration_days int not null check (duration_days between 1 and 60),
  level skill_level not null,
  price_min int not null,
  price_max int not null,
  agreed_price int,
  status mission_status not null default 'publiee',
  assignee_id uuid references student_profiles (user_id),
  revisions int not null default 0,
  delivered_at timestamptz,
  embedding vector(768), -- V2
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on missions (status);
create index on missions (company_id);

create table mission_skills (
  mission_id uuid references missions (id) on delete cascade,
  skill_id text references skills (id),
  importance int not null default 2 check (importance between 1 and 3),
  primary key (mission_id, skill_id)
);

create table applications (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references missions (id) on delete cascade,
  student_id uuid not null references student_profiles (user_id) on delete cascade,
  message text not null,
  score int not null default 0,
  why text not null default '',
  status application_status not null default 'envoyee',
  created_at timestamptz not null default now(),
  unique (mission_id, student_id)
);

create table deliveries (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references missions (id) on delete cascade,
  link text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table reviews (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references missions (id) on delete cascade,
  author_id uuid not null references profiles (id),
  target_id uuid not null references profiles (id),
  rating int not null check (rating between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now(),
  unique (mission_id, author_id)
);

create table student_badges (
  student_id uuid references student_profiles (user_id) on delete cascade,
  badge text not null,
  created_at timestamptz not null default now(),
  primary key (student_id, badge)
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references missions (id) on delete cascade,
  author_id uuid not null references profiles (id),
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

-- Paiement simulé : journal prêt pour un vrai prestataire (CMI, Payzone…)
create table transactions (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid not null references missions (id) on delete cascade,
  type transaction_type not null,
  amount int not null,
  commission int not null default 0,
  provider text not null default 'simule',
  created_at timestamptz not null default now()
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  subject text not null,
  link text not null default '',
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create table audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references profiles (id),
  mission_id uuid references missions (id) on delete set null,
  action text not null,
  from_status mission_status,
  to_status mission_status,
  created_at timestamptz not null default now()
);

-- Journal IA anonymisé (aucun texte du besoin n'est stocké)
create table ai_logs (
  id bigint generated always as identity primary key,
  company_id uuid references profiles (id) on delete set null,
  provider text not null,
  mission_type text,
  valid boolean not null,
  clarification boolean not null default false,
  removed_skills int not null default 0,
  redacted int not null default 0,
  latency_ms int not null,
  created_at timestamptz not null default now()
);

-- ---------- Création automatique du profil à l'inscription ----------
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare r user_role;
begin
  r := case when new.raw_user_meta_data ->> 'role' = 'entreprise' then 'entreprise'::user_role else 'etudiant'::user_role end;
  insert into profiles (id, role, email, full_name, consent_at)
  values (new.id, r, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''), now());
  if r = 'entreprise' then
    insert into company_profiles (user_id, name) values (new.id, coalesce(new.raw_user_meta_data ->> 'company_name', ''));
  else
    insert into student_profiles (user_id) values (new.id);
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function handle_new_user();

create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger missions_touch before update on missions for each row execute function touch_updated_at();

-- ---------- Sécurité : Row Level Security ----------
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function is_mission_party(m uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from missions where id = m and (company_id = auth.uid() or assignee_id = auth.uid()));
$$;

alter table profiles enable row level security;
alter table student_profiles enable row level security;
alter table company_profiles enable row level security;
alter table skills enable row level security;
alter table student_skills enable row level security;
alter table mission_types enable row level security;
alter table price_grid enable row level security;
alter table settings enable row level security;
alter table missions enable row level security;
alter table mission_skills enable row level security;
alter table applications enable row level security;
alter table deliveries enable row level security;
alter table reviews enable row level security;
alter table student_badges enable row level security;
alter table messages enable row level security;
alter table transactions enable row level security;
alter table notifications enable row level security;
alter table audit_log enable row level security;
alter table ai_logs enable row level security;

-- Lecture des profils publics par les utilisateurs connectés ; e-mail visible seulement par soi ou l'admin via la vue applicative
create policy "profils lisibles" on profiles for select to authenticated using (true);
create policy "profil modifiable par soi" on profiles for update to authenticated using (id = auth.uid());
create policy "profils etudiants lisibles" on student_profiles for select to authenticated using (true);
create policy "profils entreprises lisibles" on company_profiles for select to authenticated using (true);
create policy "competences etudiants lisibles" on student_skills for select to authenticated using (true);

create policy "referentiel competences" on skills for select using (true);
create policy "referentiel types" on mission_types for select using (true);
create policy "referentiel prix" on price_grid for select using (true);
create policy "parametres lisibles" on settings for select using (true);

create policy "missions visibles" on missions for select to authenticated
  using (status <> 'brouillon' or company_id = auth.uid() or is_admin());
create policy "competences des missions" on mission_skills for select to authenticated using (true);

create policy "candidatures visibles" on applications for select to authenticated
  using (student_id = auth.uid() or is_admin() or exists (select 1 from missions m where m.id = mission_id and m.company_id = auth.uid()));
create policy "livraisons visibles" on deliveries for select to authenticated using (is_mission_party(mission_id) or is_admin());
create policy "avis lisibles" on reviews for select to authenticated using (true);
create policy "badges lisibles" on student_badges for select to authenticated using (true);
create policy "messages visibles" on messages for select to authenticated using (is_mission_party(mission_id) or is_admin());
create policy "transactions visibles" on transactions for select to authenticated using (is_mission_party(mission_id) or is_admin());
create policy "notifications perso" on notifications for select to authenticated using (user_id = auth.uid());
create policy "notifications lues" on notifications for update to authenticated using (user_id = auth.uid());
create policy "audit admin" on audit_log for select to authenticated using (is_admin());
create policy "journal ia admin" on ai_logs for select to authenticated using (is_admin());

-- ---------- Droits d'accès (les projets Supabase récents ne les accordent plus automatiquement) ----------
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant select on all tables in schema public to authenticated;
grant update on profiles, notifications to authenticated;
grant select on skills, mission_types, price_grid, settings to anon;
grant execute on all functions in schema public to authenticated, service_role;
