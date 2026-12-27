import { createClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from "./supabaseConfig";

export { isSupabaseConfigured };

/** null when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set (e.g. a build without env vars). */
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!)
  : null;

/**
 * Client for the public site: always reads as an anonymous visitor, never with
 * the admin login stored in this browser. An expired admin session would
 * otherwise make every public read fail (401) and hide the events.
 */
export const publicSupabase = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        // its own key, so it never touches the admin's stored session
        storageKey: "sb-public-reads",
      },
    })
  : null;

export type Locale = "ro" | "en" | "hu" | "es" | "sk";
/** 'ro' is always present; other languages are optional. */
export type I18nText = { ro: string } & Partial<Record<Exclude<Locale, "ro">, string>>;

/** One option of the registration form (names are in English only). */
export type RegistrationPackage = {
  /** Stable id (counts of used places refer to it, so reordering or renaming keeps them). */
  id?: string;
  name: string;
  /** Standard price, e.g. "120 €". */
  price: string;
  /** Lower price for the first `places` sign-ups of this package. */
  super_early?: { price: string; places: number };
  /** Lower price until the end of `until` (YYYY-MM-DD, Romanian time). */
  early?: { price: string; until: string };
};

/** The site's registration form of one event: only its packages (see docs/registration). */
export type RegistrationForm = {
  packages: RegistrationPackage[];
  /** Show the optional "I would also like a private lesson" checkbox. */
  private_lesson?: boolean;
};

/**
 * Set once per person in admin > "Contul meu"; the settings of an event's
 * creator apply to that event.
 */
export type RegistrationSettings = {
  /** Google Apps Script web app that writes each sign-up into the Google Sheet. */
  sheet_url: string | null;
  /** EmailJS account of that person: all three set, or no email is sent. */
  emailjs_service_id: string | null;
  emailjs_template_id: string | null;
  emailjs_public_key: string | null;
};

export type EventType =
  | "altul"
  | "curs"
  | "encuentro"
  | "festival"
  | "maraton"
  | "milonga"
  | "practica"
  | "workshop";

export type EventRow = {
  id: string;
  slug: string;
  type: EventType;
  start_at: string;
  end_at: string;
  title: I18nText;
  summary: I18nText | null;
  content: I18nText | null;
  location: string | null;
  /** Optional map point picked in the admin (both set or both null). */
  latitude: number | null;
  longitude: number | null;
  image_path: string | null;
  external_url: string | null;
  /** Optional sign-up link (Google Form, another site...); the event page shows a button only when set. */
  registration_url: string | null;
  /** Settings of the site's own registration form; null when the event has none. */
  registration_form: RegistrationForm | null;
  status: "draft" | "published";
  created_by: string | null;
  created_at: string;
  updated_at: string;
};
