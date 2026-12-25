-- Optional sign-up link per event (Google Form, another site, ...).
-- The public event page shows a "Register" button only when it is set.
alter table public.events
  add column if not exists registration_url text
  check (registration_url is null or registration_url ~* '^https?://');
