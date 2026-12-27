-- Registration settings are set once per person (admin > "Contul meu"), not on
-- every event. An event only says that it uses the site form and lists its
-- packages; the settings of whoever created the event apply.
--
-- sheet_url: Google Apps Script web app (required to use the site form).
-- emailjs_*: optional; all three set = a confirmation email is sent from that
--            person's own EmailJS account, otherwise no email is sent.

-- Every admin may use the site form: remove the short-lived "admin only" rule
-- (only exists if an earlier draft of these changes was run).
drop trigger if exists events_guard_registration_form on public.events;
drop function if exists public.events_guard_registration_form();

create table if not exists public.registration_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  sheet_url text check (sheet_url is null or sheet_url ~* '^https://script\.google\.com/'),
  emailjs_service_id text,
  emailjs_template_id text,
  emailjs_public_key text,
  updated_at timestamptz not null default now(),
  constraint registration_settings_emailjs_complete check (
    (emailjs_service_id is null and emailjs_template_id is null and emailjs_public_key is null)
    or (emailjs_service_id is not null and emailjs_template_id is not null and emailjs_public_key is not null)
  )
);

alter table public.registration_settings enable row level security;
revoke all on public.registration_settings from anon, authenticated;
grant select, insert, update, delete on public.registration_settings to authenticated;

-- Everyone manages their own settings; the admin can read everyone's (to edit their events).
create policy "registration_settings: own or admin reads"
  on public.registration_settings for select
  to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "registration_settings: own insert"
  on public.registration_settings for insert
  to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_active_staff()));

create policy "registration_settings: own update"
  on public.registration_settings for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (select public.is_active_staff()));

create policy "registration_settings: own delete"
  on public.registration_settings for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- The public registration page reads the settings of one published event's
-- creator, and only when that event uses the site form. These values are
-- public by nature (the visitor's browser sends to them), but are never listed.
create or replace function public.event_registration_settings(event_id uuid)
returns table (
  sheet_url text,
  emailjs_service_id text,
  emailjs_template_id text,
  emailjs_public_key text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.sheet_url, s.emailjs_service_id, s.emailjs_template_id, s.emailjs_public_key
  from public.events e
  join public.registration_settings s on s.user_id = e.created_by
  where e.id = event_id
    and e.status = 'published'
    and e.registration_form is not null
    and s.sheet_url is not null;
$$;

revoke all on function public.event_registration_settings(uuid) from public;
grant execute on function public.event_registration_settings(uuid) to anon, authenticated;

-- Move the Sheet link that events already had (stage 2 stored it per event)
-- into the creator's settings. EmailJS details are entered again in "Contul meu".
insert into public.registration_settings (user_id, sheet_url)
select distinct on (e.created_by) e.created_by, e.registration_form ->> 'sheet_url'
from public.events e
where e.registration_form ? 'sheet_url' and e.created_by is not null
order by e.created_by, e.updated_at desc
on conflict (user_id) do nothing;

-- Events now keep only their packages.
alter table public.events drop constraint if exists events_registration_form_valid;
update public.events
set registration_form = registration_form - 'sheet_url' - 'email_template'
where registration_form is not null;
alter table public.events
  add constraint events_registration_form_valid check (
    registration_form is null
    or (
      jsonb_typeof(registration_form) = 'object'
      and jsonb_typeof(registration_form -> 'packages') = 'array'
      and jsonb_array_length(registration_form -> 'packages') > 0
    )
  );
