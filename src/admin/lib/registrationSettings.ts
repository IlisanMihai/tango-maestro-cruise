import type { RegistrationSettings } from "@/lib/supabase";

// Registration settings of one person ("Contul meu"): validation shared by the page and tests.

/** Address of a Google Apps Script web app (what the Sheet receives sign-ups from). */
export const SHEET_URL_PATTERN = /^https:\/\/script\.google\.com\/\S+$/i;

export type Values = { sheet_url: string; service: string; template: string; key: string };

export const valuesFrom = (s: RegistrationSettings | null): Values => ({
  sheet_url: s?.sheet_url ?? "",
  service: s?.emailjs_service_id ?? "",
  template: s?.emailjs_template_id ?? "",
  key: s?.emailjs_public_key ?? "",
});

/** Messages are admin translation keys; empty when the values can be saved. */
export function registrationSettingsErrors(v: Values): Partial<Record<"sheet_url" | "emailjs", string>> {
  const errors: Partial<Record<"sheet_url" | "emailjs", string>> = {};
  if (v.sheet_url.trim() && !SHEET_URL_PATTERN.test(v.sheet_url.trim())) errors.sheet_url = "errors.sheetUrlFormat";
  const filled = [v.service, v.template, v.key].filter((x) => x.trim() !== "").length;
  if (filled !== 0 && filled !== 3) errors.emailjs = "errors.emailjsIncomplete";
  return errors;
}

export const registrationSettingsQueryKey = (userId: string) => ["admin", "registration-settings", userId];
