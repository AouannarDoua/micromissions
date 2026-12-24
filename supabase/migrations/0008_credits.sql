-- MicroMissions v1.4 : crédits (achat, débit atomique, déblocage)
-- Ne modifie pas les migrations précédentes ni la table transactions existante.

-- ---------- Solde de crédits ----------
create table if not exists credit_balances (
  user_id uuid primary key references profiles (id) on delete cascade,
  balance int not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

-- ---------- Mouvements de crédits ----------
create table if not exists credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  type text not null check (type in ('achat', 'debit_candidat', 'debit_offre', 'bonus_dev')),
  amount int not null, -- positif pour crédit, négatif pour débit
  order_ref text,      -- référence de paiement externe (idempotence)
  unlock_ref text,    -- référence de déblocage (idempotence)
  created_at timestamptz not null default now()
);
create unique index if not exists credit_transactions_order_ref_unique on credit_transactions (order_ref) where order_ref is not null;
create unique index if not exists credit_transactions_unlock_ref_unique on credit_transactions (unlock_ref) where unlock_ref is not null;

-- ---------- Commandes de paiement de crédits ----------
create table if not exists credit_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  credits int not null check (credits > 0),
  price_mad int not null check (price_mad > 0),
  status text not null default 'en_attente' check (status in ('en_attente', 'payee', 'echec', 'annulee')),
  provider text not null default 'simule',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table credit_orders enable row level security;
create policy "commandes lisibles par soi" on credit_orders for select to authenticated using (user_id = auth.uid());
create policy "commandes admin" on credit_orders for select to authenticated using (is_admin());

-- ---------- Déblocages ----------
create table if not exists credit_unlocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles (id) on delete cascade,
  target_type text not null check (target_type in ('candidate', 'offer')),
  target_id uuid not null,
  created_at timestamptz not null default now(),
  unique (user_id, target_type, target_id)
);

-- ---------- Consentement étudiant ----------
alter table student_profiles add column if not exists consent_unlock boolean not null default false;

-- ---------- RLS : lecture seule pour l'utilisateur, écriture uniquement via service role ----------
alter table credit_balances enable row level security;
alter table credit_transactions enable row level security;
alter table credit_unlocks enable row level security;

create policy "solde lisible par soi" on credit_balances for select to authenticated using (user_id = auth.uid());
create policy "solde admin" on credit_balances for select to authenticated using (is_admin());

create policy "mouvements lisibles par soi" on credit_transactions for select to authenticated using (user_id = auth.uid());
create policy "mouvements admin" on credit_transactions for select to authenticated using (is_admin());

create policy "deblocages lisibles par soi" on credit_unlocks for select to authenticated using (user_id = auth.uid());
create policy "deblocages admin" on credit_unlocks for select to authenticated using (is_admin());

-- Aucune policy d'insert/update/delete pour authenticated : seul service_role écrit.

-- ---------- Fonction atomique : crédit d'achat (idempotent sur order_ref) ----------
create or replace function add_credits(p_user_id uuid, p_amount int, p_order_ref text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  -- Idempotence : si la référence existe déjà, rien à faire.
  if exists (select 1 from credit_transactions where order_ref = p_order_ref) then
    return true;
  end if;
  insert into credit_balances (user_id, balance) values (p_user_id, 0) on conflict (user_id) do nothing;
  update credit_balances set balance = balance + p_amount, updated_at = now() where user_id = p_user_id;
  insert into credit_transactions (user_id, type, amount, order_ref) values (p_user_id, 'achat', p_amount, p_order_ref);
  return true;
end $$;

-- ---------- Fonction atomique : débit + déblocage (verrou, pas de solde négatif) ----------
create or replace function debit_and_unlock(p_user_id uuid, p_amount int, p_type text, p_unlock_ref text, p_target_type text, p_target_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_balance int;
begin
  -- Idempotence : déblocage déjà effectué.
  if exists (select 1 from credit_unlocks where user_id = p_user_id and target_type = p_target_type and target_id = p_target_id) then
    return true;
  end if;
  -- Verrou sur la ligne de solde (création si absente).
  insert into credit_balances (user_id, balance) values (p_user_id, 0) on conflict (user_id) do nothing;
  select balance into v_balance from credit_balances where user_id = p_user_id for update;
  if v_balance < p_amount then
    return false;
  end if;
  update credit_balances set balance = balance - p_amount, updated_at = now() where user_id = p_user_id;
  insert into credit_transactions (user_id, type, amount, unlock_ref) values (p_user_id, p_type, -p_amount, p_unlock_ref);
  insert into credit_unlocks (user_id, target_type, target_id) values (p_user_id, p_target_type, p_target_id);
  return true;
end $$;

grant execute on function add_credits(uuid, int, text) to service_role;
grant execute on function debit_and_unlock(uuid, int, text, text, text, uuid) to service_role;

-- ---------- CORRECTIF SECURITE ----------
create or replace function debit_and_unlock(p_user_id uuid, p_amount int, p_type text, p_unlock_ref text, p_target_type text, p_target_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_balance int;
begin
  if p_amount <= 0 then
    raise exception 'Montant invalide';
  end if;
  insert into credit_balances (user_id, balance) values (p_user_id, 0) on conflict (user_id) do nothing;
  -- Verrou d'abord, vérification ensuite : deux clics simultanés ne débitent qu'une fois.
  select balance into v_balance from credit_balances where user_id = p_user_id for update;
  if exists (select 1 from credit_unlocks where user_id = p_user_id and target_type = p_target_type and target_id = p_target_id) then
    return true;
  end if;
  if v_balance < p_amount then
    return false;
  end if;
  update credit_balances set balance = balance - p_amount, updated_at = now() where user_id = p_user_id;
  insert into credit_transactions (user_id, type, amount, unlock_ref) values (p_user_id, p_type, -p_amount, p_unlock_ref);
  insert into credit_unlocks (user_id, target_type, target_id) values (p_user_id, p_target_type, p_target_id);
  return true;
end $$;

-- Par défaut, PostgreSQL laisse tout le monde exécuter une fonction : on retire ce droit.
revoke all on function add_credits(uuid, int, text) from public, anon, authenticated;
revoke all on function debit_and_unlock(uuid, int, text, text, text, uuid) from public, anon, authenticated;
grant execute on function add_credits(uuid, int, text) to service_role;
grant execute on function debit_and_unlock(uuid, int, text, text, text, uuid) to service_role;

-- E-mails non lisibles par les autres comptes (sinon le déblocage payant ne protège rien),
-- et aucun compte ne peut changer son propre rôle depuis le navigateur.
revoke select, insert, update, delete on profiles from anon, authenticated;
grant select (id, role, full_name, city, consent_at, created_at) on profiles to authenticated;

grant select, insert, update, delete on credit_orders, credit_balances, credit_transactions, credit_unlocks to service_role;
