-- Settings of the site's own registration form, per event (null = no form).
-- Edited in the admin; the public page /events/<slug>/register reads them.
--
-- Shape:
-- {
--   "sheet_url": "https://script.google.com/macros/s/.../exec",  -- Google Apps Script web app
--   "email_template": "template_xxx",                             -- EmailJS template (optional)
--   "packages": [ { "name": "Full pass", "price": "300 lei" }, ... ]
-- }

alter table public.events
  add column if not exists registration_form jsonb;

alter table public.events
  add constraint events_registration_form_valid check (
    registration_form is null
    or (
      jsonb_typeof(registration_form) = 'object'
      and registration_form ->> 'sheet_url' ~* '^https://script\.google\.com/'
      and jsonb_typeof(registration_form -> 'packages') = 'array'
      and jsonb_array_length(registration_form -> 'packages') > 0
    )
  );
