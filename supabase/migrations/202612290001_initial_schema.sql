-- PSE Businesses: Supabase/PostgreSQL foundation.
-- Apply in Supabase SQL Editor or with Supabase CLI migrations.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default '',
  role text not null default 'user' check (role in ('user','admin')),
  suspended boolean not null default false,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create or replace function public.is_pse_admin()
returns boolean language sql stable security definer
set search_path = public
as $$ select exists(select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and not p.suspended); $$;

create or replace function public.current_pse_role()
returns text language sql stable security definer
set search_path = public
as $ select p.role from public.profiles p where p.id = auth.uid(); $;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer
set search_path = public
as $$ begin
  insert into public.profiles(id,email,display_name,role)
  values(new.id, coalesce(new.email,''), coalesce(new.raw_user_meta_data->>'display_name',''), 'user')
  on conflict (id) do nothing;
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

create table if not exists public.businesses (
 id uuid primary key default gen_random_uuid(), name text not null, slug text unique not null,
 sector text not null default '', description text not null default '', website text,
 status text not null default 'active', logo_url text, metadata jsonb not null default '{}',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.services (
 id uuid primary key default gen_random_uuid(), business_id uuid references public.businesses(id) on delete set null,
 name text not null, description text not null default '', price numeric(18,2), currency text not null default 'USD',
 status text not null default 'active', created_at timestamptz not null default now()
);
create table if not exists public.transactions (
 id uuid primary key default gen_random_uuid(), business_id uuid references public.businesses(id) on delete set null,
 source_system text, external_transaction_id text, transaction_type text not null default 'other',
 gross_amount numeric(20,4) not null default 0, source_currency char(3) not null default 'USD',
 usd_amount numeric(20,4), exchange_rate numeric(24,10), exchange_rate_at timestamptz,
 platform_fee numeric(20,4) not null default 0, processing_fee numeric(20,4) not null default 0,
 seller_or_driver_payout numeric(20,4) not null default 0, refund_amount numeric(20,4) not null default 0,
 net_pse_revenue numeric(20,4) not null default 0,
 status text not null default 'pending' check(status in ('pending','verified','settled','failed','refunded','disputed')),
 occurred_at timestamptz, source_reference text, raw_summary jsonb not null default '{}',
 synced_at timestamptz, created_at timestamptz not null default now(),
 unique(source_system, external_transaction_id)
);
create table if not exists public.subscriptions (
 id uuid primary key default gen_random_uuid(), business_id uuid references public.businesses(id) on delete set null,
 customer_ref text, provider text, external_id text, plan text, amount numeric(18,2) not null default 0,
 currency char(3) not null default 'USD', status text not null default 'pending',
 current_period_start timestamptz, current_period_end timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.investments (
 id uuid primary key default gen_random_uuid(), business_id uuid references public.businesses(id) on delete set null,
 investor_name text, amount numeric(18,2) not null default 0, currency char(3) not null default 'USD',
 status text not null default 'proposed', invested_at timestamptz, notes text, created_at timestamptz not null default now()
);
create table if not exists public.customers (
 id uuid primary key default gen_random_uuid(), business_id uuid references public.businesses(id) on delete set null,
 name text not null, email text, phone text, notes text, created_at timestamptz not null default now()
);
create table if not exists public.announcements (
 id uuid primary key default gen_random_uuid(), title text not null, body text not null,
 published boolean not null default false, published_at timestamptz, created_at timestamptz not null default now()
);
create table if not exists public.messages (
 id uuid primary key default gen_random_uuid(), name text not null, email text not null,
 subject text not null, body text not null, read boolean not null default false,
 created_at timestamptz not null default now()
);
create table if not exists public.notifications (
 id uuid primary key default gen_random_uuid(), title text not null, body text not null,
 kind text not null default 'info', read boolean not null default false, created_at timestamptz not null default now()
);
create table if not exists public.audit_logs (
 id uuid primary key default gen_random_uuid(), actor_id uuid references auth.users(id) on delete set null,
 actor_email text not null default 'system', action text not null, target text not null default '',
 details text not null default '', created_at timestamptz not null default now()
);
create table if not exists public.business_integrations (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses(id) on delete cascade,
 provider text not null, status text not null default 'not_connected' check(status in ('not_connected','connected','sync_delayed','error')),
 last_sync_at timestamptz, last_error text, config jsonb not null default '{}',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(business_id, provider)
);
create table if not exists public.sync_jobs (
 id uuid primary key default gen_random_uuid(), integration_id uuid references public.business_integrations(id) on delete cascade,
 status text not null default 'queued', cursor jsonb, records_seen integer not null default 0,
 started_at timestamptz, completed_at timestamptz, error text, created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.services enable row level security;
alter table public.transactions enable row level security;
alter table public.subscriptions enable row level security;
alter table public.investments enable row level security;
alter table public.customers enable row level security;
alter table public.announcements enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.business_integrations enable row level security;
alter table public.sync_jobs enable row level security;

-- Profiles: users may read/update only their safe own profile fields; admins manage profiles.
create policy "profiles_select_own_or_admin" on public.profiles for select using (id = auth.uid() or public.is_pse_admin());
create policy "profiles_update_own_safe_or_admin" on public.profiles for update
using (id = auth.uid() or (public.is_pse_admin() and id <> auth.uid()))
with check ((id = auth.uid() and role = public.current_pse_role()) or (public.is_pse_admin() and id <> auth.uid()));

-- Public portfolio content; all writes require an administrator.
create policy "businesses_public_read" on public.businesses for select using (true);
create policy "businesses_admin_write" on public.businesses for all using (public.is_pse_admin()) with check (public.is_pse_admin());
create policy "services_public_read" on public.services for select using (true);
create policy "services_admin_write" on public.services for all using (public.is_pse_admin()) with check (public.is_pse_admin());
create policy "announcements_published_read" on public.announcements for select using (published or public.is_pse_admin());
create policy "announcements_admin_write" on public.announcements for all using (public.is_pse_admin()) with check (public.is_pse_admin());

-- Anyone may submit a contact message; only admins may view/manage it.
create policy "messages_public_submit" on public.messages for insert with check (read = false);
create policy "messages_admin_manage" on public.messages for all using (public.is_pse_admin()) with check (public.is_pse_admin());

-- Private operational and financial tables.
create policy "transactions_admin_only" on public.transactions for all using (public.is_pse_admin()) with check (public.is_pse_admin());
create policy "subscriptions_admin_only" on public.subscriptions for all using (public.is_pse_admin()) with check (public.is_pse_admin());
create policy "investments_admin_only" on public.investments for all using (public.is_pse_admin()) with check (public.is_pse_admin());
create policy "customers_admin_only" on public.customers for all using (public.is_pse_admin()) with check (public.is_pse_admin());
create policy "notifications_admin_only" on public.notifications for all using (public.is_pse_admin()) with check (public.is_pse_admin());
create policy "audit_logs_admin_read" on public.audit_logs for select using (public.is_pse_admin());
create policy "integrations_admin_only" on public.business_integrations for all using (public.is_pse_admin()) with check (public.is_pse_admin());
create policy "sync_jobs_admin_only" on public.sync_jobs for all using (public.is_pse_admin()) with check (public.is_pse_admin());

create index if not exists transactions_business_date_idx on public.transactions(business_id, occurred_at desc);
create index if not exists transactions_status_idx on public.transactions(status);
create index if not exists audit_logs_created_at_idx on public.audit_logs(created_at desc);
create index if not exists sync_jobs_status_idx on public.sync_jobs(status, created_at);
