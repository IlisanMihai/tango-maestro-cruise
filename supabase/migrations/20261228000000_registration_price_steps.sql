-- Price steps of the site's registration form.
--
-- A package in events.registration_form.packages may have, besides its
-- standard "price":
--   "super_early": { "price": "80 €", "places": 10 }      -- the first 10 sign-ups
--   "early":       { "price": "100 €", "until": "2027-03-01" } -- until that day (Romanian time)
--
-- Used super early bird places are counted here, per event and package, with
-- no personal data. A counted sign-up stays counted (withdrawals are handled by hand).

create table if not exists public.registration_claims (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events (id) on delete cascade,
  package_id text not null,
  tier text not null check (tier in ('super_early', 'early', 'standard')),
  created_at timestamptz not null default now()
);

create index if not exists registration_claims_event_package
  on public.registration_claims (event_id, package_id, tier);

alter table public.registration_claims enable row level security;
revoke all on public.registration_claims from anon, authenticated;
grant select on public.registration_claims to authenticated;

-- Staff see the counts of the events they can edit (shown in the admin).
create policy "registration_claims: staff read own events, admin all"
  on public.registration_claims for select
  to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1 from public.events e
      where e.id = registration_claims.event_id
        and e.created_by = (select auth.uid())
        and (select public.is_active_staff())
    )
  );

-- Public page: how many super early bird places each package already used.
create or replace function public.registration_price_status(p_event_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(c.package_id, c.used), '{}'::jsonb)
  from (
    select rc.package_id, count(*)::int as used
    from public.registration_claims rc
    join public.events e on e.id = rc.event_id
    where rc.event_id = p_event_id
      and rc.tier = 'super_early'
      and e.status = 'published'
      and e.registration_form is not null
    group by rc.package_id
  ) c;
$$;

revoke all on function public.registration_price_status(uuid) from public;
grant execute on function public.registration_price_status(uuid) to anon, authenticated;

-- Called when a visitor sends the form. Works out the price that applies right
-- now; if it is the one the visitor saw (p_expected_tier), the sign-up is
-- counted and { tier, price, claimed: true } is returned. Otherwise nothing is
-- counted and the new price comes back with claimed: false, so the visitor can
-- confirm it. Two visitors on the last cheap place: only one gets it.
create or replace function public.claim_registration_price(p_event_id uuid, p_package_id text, p_expected_tier text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_form jsonb;
  v_end timestamptz;
  v_pkg jsonb;
  v_used int;
  v_tier text;
  v_price text;
begin
  select e.registration_form, e.end_at into v_form, v_end
  from public.events e
  where e.id = p_event_id and e.status = 'published' and e.registration_form is not null;
  if v_form is null then
    raise exception 'no registration form' using errcode = 'P0002';
  end if;
  if v_end < now() then
    raise exception 'registration closed' using errcode = 'P0001';
  end if;

  select p into v_pkg
  from jsonb_array_elements(v_form -> 'packages') p
  where coalesce(nullif(p ->> 'id', ''), p ->> 'name') = p_package_id
  limit 1;
  if v_pkg is null then
    raise exception 'unknown package' using errcode = 'P0002';
  end if;

  -- One sign-up at a time per package, so the last place is never given twice.
  perform pg_advisory_xact_lock(hashtextextended(p_event_id::text || ':' || p_package_id, 0));

  select count(*) into v_used
  from public.registration_claims rc
  where rc.event_id = p_event_id and rc.package_id = p_package_id and rc.tier = 'super_early';

  if v_pkg ? 'super_early' and v_used < coalesce((v_pkg -> 'super_early' ->> 'places')::int, 0) then
    v_tier := 'super_early';
    v_price := v_pkg -> 'super_early' ->> 'price';
  elsif v_pkg ? 'early'
    and (now() at time zone 'Europe/Bucharest')::date <= (v_pkg -> 'early' ->> 'until')::date then
    v_tier := 'early';
    v_price := v_pkg -> 'early' ->> 'price';
  else
    v_tier := 'standard';
    v_price := v_pkg ->> 'price';
  end if;

  if p_expected_tier is distinct from v_tier then
    return jsonb_build_object('tier', v_tier, 'price', v_price, 'claimed', false);
  end if;

  insert into public.registration_claims (event_id, package_id, tier)
  values (p_event_id, p_package_id, v_tier);
  return jsonb_build_object('tier', v_tier, 'price', v_price, 'claimed', true);
end;
$$;

revoke all on function public.claim_registration_price(uuid, text, text) from public;
grant execute on function public.claim_registration_price(uuid, text, text) to anon, authenticated;
