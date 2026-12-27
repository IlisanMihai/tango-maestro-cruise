import type { EventRow, RegistrationForm, RegistrationSettings } from "./supabase";
import { LANGUAGES, type Language } from "@/i18n/languages";
import { formatEventDates, localizedText } from "./events";
import { TIER_LABELS, type PriceTier } from "./pricing";

/** What a visitor types in the form. */
export type RegistrationInput = {
  name: string;
  email: string;
  phone: string;
  /** Index in the event's package list. */
  packageIndex: number;
  /** Ticked "I would also like a private lesson" (only offered when the event enables it). */
  privateLesson?: boolean;
};

/**
 * Everything sent for one sign-up. The Google Sheet keeps the participant's
 * columns; the EmailJS template can use all of them (as {{name}}, {{email}}, ...).
 * Keep docs/registration/README.md in sync when changing them.
 */
export type RegistrationSubmission = {
  /** Database id: never changes, so the Sheet keeps one tab per event even if its address changes. */
  event_id: string;
  event: string;
  event_title: string;
  event_date: string;
  event_location: string;
  event_url: string;
  name: string;
  email: string;
  phone: string;
  package: string;
  price: string;
  /** "Super early bird", "Early bird" or "Standard": the step the price came from. */
  price_tier: string;
  /** "Da" / "Nu" when the event offers private lessons, otherwise empty. */
  private_lesson: string;
  language: Language;
  submitted_at: string;
};

export function buildSubmission(
  event: Pick<EventRow, "id" | "slug" | "title" | "start_at" | "end_at" | "location">,
  form: RegistrationForm,
  input: RegistrationInput,
  language: Language,
  eventUrl: string,
  /** The price the database confirmed for this sign-up (see claimRegistrationPrice). */
  priced: { tier: PriceTier; price: string },
  now = new Date(),
): RegistrationSubmission {
  const chosen = form.packages[input.packageIndex];
  return {
    event_id: event.id,
    event: event.slug,
    // Romanian title in the Sheet and the email, whatever the visitor's language.
    event_title: localizedText(event.title, "ro"),
    event_date: formatEventDates(event.start_at, event.end_at, "ro"),
    event_location: event.location ?? "",
    event_url: eventUrl,
    name: input.name.trim(),
    email: input.email.trim(),
    phone: input.phone.trim(),
    package: chosen?.name ?? "",
    price: priced.price,
    price_tier: TIER_LABELS[priced.tier],
    private_lesson: form.private_lesson ? (input.privateLesson ? "Da" : "Nu") : "",
    language,
    submitted_at: now.toISOString(),
  };
}

/**
 * Variables for the EmailJS template: the submission plus is_ro, is_en, is_hu,
 * is_es, is_sk (only the visitor's language is true), so one template can hold
 * a text per language in {{#is_ro}}...{{/is_ro}} blocks.
 */
export function emailParams(data: RegistrationSubmission): Record<string, string | boolean> {
  const flags = Object.fromEntries(LANGUAGES.map((lng) => [`is_${lng}`, lng === data.language]));
  return { ...data, ...flags };
}

/** The settings can take sign-ups (a Sheet is set). */
export function canTakeRegistrations(settings: RegistrationSettings | null): settings is RegistrationSettings & { sheet_url: string } {
  return Boolean(settings?.sheet_url?.trim());
}

/** A confirmation email is sent only with a complete EmailJS account. */
export function sendsEmail(settings: RegistrationSettings | null): boolean {
  return Boolean(
    settings?.emailjs_service_id?.trim() && settings.emailjs_template_id?.trim() && settings.emailjs_public_key?.trim(),
  );
}

export class SheetError extends Error {}
export class EmailError extends Error {}

/**
 * 1. Writes the sign-up into the Google Sheet (the record that matters).
 * 2. Sends the confirmation email through EmailJS, when the event's creator set it up.
 * A failed email does not undo the sign-up: it throws EmailError after the Sheet got it.
 * Resolves to true when an email was sent.
 */
export async function submitRegistration(settings: RegistrationSettings, data: RegistrationSubmission): Promise<boolean> {
  if (!canTakeRegistrations(settings)) throw new SheetError("no sheet");
  try {
    // Plain text body and no-cors: Google Apps Script accepts it without a CORS preflight.
    await fetch(settings.sheet_url.trim(), { method: "POST", mode: "no-cors", body: JSON.stringify(data) });
  } catch (e) {
    throw new SheetError(String(e));
  }
  if (!sendsEmail(settings)) return false;
  try {
    const { default: emailjs } = await import("@emailjs/browser");
    await emailjs.send(
      settings.emailjs_service_id!.trim(),
      settings.emailjs_template_id!.trim(),
      emailParams(data),
      settings.emailjs_public_key!.trim(),
    );
    return true;
  } catch (e) {
    // EmailJS answers with { status, text }, e.g. 400 "The template ID is invalid": shown in the browser console.
    const detail = e && typeof e === "object" && "text" in e ? `${(e as { status?: number }).status} ${(e as { text?: string }).text}` : String(e);
    console.error("EmailJS:", detail);
    throw new EmailError(detail);
  }
}

/** The event uses the site's own form. */
export function hasRegistrationForm(event: Pick<EventRow, "registration_form">): boolean {
  return Boolean(event.registration_form?.packages?.length);
}

/** Settings of a published event's creator, for the public page; null when the form cannot take sign-ups. */
export async function fetchEventRegistrationSettings(eventId: string): Promise<RegistrationSettings | null> {
  const supabase = await publicClient();
  const { data, error } = await supabase.rpc("event_registration_settings", { event_id: eventId });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as RegistrationSettings | undefined;
  return row ?? null;
}

async function publicClient() {
  const { publicSupabase } = await import("@/lib/supabase");
  if (!publicSupabase) throw new Error("Supabase is not configured");
  return publicSupabase;
}

/** Used super early bird places per package id of a published event. */
export async function fetchPriceStatus(eventId: string): Promise<Record<string, number>> {
  const supabase = await publicClient();
  const { data, error } = await supabase.rpc("registration_price_status", { p_event_id: eventId });
  if (error) throw error;
  return (data ?? {}) as Record<string, number>;
}

export type ClaimedPrice = { tier: PriceTier; price: string; claimed: boolean };

/**
 * Asks the database for the price that applies right now. When it is the one the
 * visitor saw (expected), the sign-up is counted (claimed: true); otherwise the
 * new price comes back unclaimed, to be confirmed by the visitor.
 */
export async function claimRegistrationPrice(eventId: string, packageId: string, expected: PriceTier): Promise<ClaimedPrice> {
  const supabase = await publicClient();
  const { data, error } = await supabase.rpc("claim_registration_price", {
    p_event_id: eventId,
    p_package_id: packageId,
    p_expected_tier: expected,
  });
  if (error) throw new SheetError(error.message);
  return data as ClaimedPrice;
}
