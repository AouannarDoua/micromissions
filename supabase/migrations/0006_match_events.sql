-- Server-only writes after authentication. No company access to private votes.
create table if not exists public.match_events (
  id bigint generated always as identity primary key,
  student_id uuid not null references public.student_profiles(user_id) on delete cascade,
  mission_id uuid not null references public.missions(id) on delete cascade,
  action text not null check(action in ('view','like','skip','reset')),
  skills text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists match_history on public.match_events(student_id,id desc);
alter table public.match_events enable row level security;
revoke all on public.match_events from public, anon, authenticated;
grant select,insert on public.match_events to service_role;
grant select on public.match_events to authenticated;
drop policy if exists own_feedback on public.match_events;
create policy own_feedback on public.match_events for select to authenticated using (student_id=auth.uid());
