import { z } from "zod";
import { EVENT_TYPES } from "@/lib/events";
import type { EventRow, EventType, I18nText, Locale, RegistrationForm, RegistrationPackage } from "@/lib/supabase";
import { newPackageId } from "@/lib/pricing";
import { LANGUAGES } from "@/i18n/languages";
import { fromBucharestInput, toBucharestInput } from "./datetime";
import { SLUG_PATTERN } from "./slug";

type TextByLanguage = Record<Locale, string>;

const emptyTexts = (): TextByLanguage => ({ ro: "", en: "", hu: "", es: "", sk: "" });

const texts = z.object({ ro: z.string(), en: z.string(), hu: z.string(), es: z.string(), sk: z.string() });

/** A translated field may stay empty, but once any language is filled, Romanian is required. */
const romanianIfAny = (value: TextByLanguage) =>
  value.ro.trim() !== "" || LANGUAGES.every((lng) => value[lng].trim() === "");

/** How visitors register: no button, an outside link, or the site's own form. */
export const REGISTRATION_MODES = ["none", "link", "form"] as const;
export type RegistrationMode = (typeof REGISTRATION_MODES)[number];

/** A package as edited in the admin; the price steps are optional (see src/lib/pricing.ts). */
const registrationPackage = z.object({
  id: z.string(),
  name: z.string(),
  price: z.string(),
  has_super_early: z.boolean(),
  super_early_price: z.string(),
  super_early_places: z.string(),
  has_early: z.boolean(),
  early_price: z.string(),
  early_until: z.string(),
});
export type PackageFormValues = z.infer<typeof registrationPackage>;

export const emptyPackage = (): PackageFormValues => ({
  id: newPackageId(),
  name: "",
  price: "",
  has_super_early: false,
  super_early_price: "",
  super_early_places: "",
  has_early: false,
  early_price: "",
  early_until: "",
});

function packageFormFrom(pkg: RegistrationPackage): PackageFormValues {
  return {
    ...emptyPackage(),
    // Older packages had no id: the counts then use the name (see packageKey).
    id: pkg.id || pkg.name,
    name: pkg.name,
    price: pkg.price,
    has_super_early: Boolean(pkg.super_early),
    super_early_price: pkg.super_early?.price ?? "",
    super_early_places: pkg.super_early ? String(pkg.super_early.places) : "",
    has_early: Boolean(pkg.early),
    early_price: pkg.early?.price ?? "",
    early_until: pkg.early?.until ?? "",
  };
}

function packageFrom(pkg: PackageFormValues): RegistrationPackage {
  const out: RegistrationPackage = { id: pkg.id, name: pkg.name.trim(), price: pkg.price.trim() };
  if (pkg.has_super_early) {
    out.super_early = { price: pkg.super_early_price.trim(), places: Number(pkg.super_early_places) };
  }
  if (pkg.has_early) out.early = { price: pkg.early_price.trim(), until: pkg.early_until };
  return out;
}

/** Messages are keys of the "admin" translations (errors.*), translated where shown. */
export const eventFormSchema = z
  .object({
    type: z.enum(EVENT_TYPES as [EventType, ...EventType[]], {
      errorMap: () => ({ message: "errors.typeRequired" }),
    }),
    start: z.string().min(1, "errors.startRequired"),
    end: z.string().min(1, "errors.endRequired"),
    slug: z
      .string()
      .min(1, "errors.slugRequired")
      .regex(SLUG_PATTERN, "errors.slugFormat"),
    status: z.enum(["draft", "published"]),
    location: z.string(),
    external_url: z
      .string()
      .trim()
      .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "errors.urlFormat"),
    registration_mode: z.enum(REGISTRATION_MODES),
    registration_url: z
      .string()
      .trim()
      .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "errors.urlFormat"),
    packages: z.array(registrationPackage),
    private_lesson: z.boolean(),
    image_path: z.string().nullable(),
    latitude: z.number().min(-90).max(90).nullable(),
    longitude: z.number().min(-180).max(180).nullable(),
    title: texts.refine((v) => v.ro.trim() !== "", { message: "errors.titleRequired", path: ["ro"] }),
    summary: texts.refine(romanianIfAny, { message: "errors.summaryNeedsRo", path: ["ro"] }),
    content: texts.refine(romanianIfAny, { message: "errors.contentNeedsRo", path: ["ro"] }),
  })
  .refine((v) => !v.start || !v.end || v.end >= v.start, {
    message: "errors.endBeforeStart",
    path: ["end"],
  })
  .superRefine((v, ctx) => {
    if (v.registration_mode === "link" && !v.registration_url.trim()) {
      ctx.addIssue({ code: "custom", message: "errors.registrationUrlRequired", path: ["registration_url"] });
    }
    if (v.registration_mode !== "form") return;
    if (v.packages.length === 0) {
      ctx.addIssue({ code: "custom", message: "errors.packagesRequired", path: ["packages"] });
    }
    v.packages.forEach((pkg, index) => {
      if (!pkg.name.trim()) {
        ctx.addIssue({ code: "custom", message: "errors.packageNameRequired", path: ["packages", index, "name"] });
      }
      if (!pkg.price.trim()) {
        ctx.addIssue({ code: "custom", message: "errors.packagePriceRequired", path: ["packages", index, "price"] });
      }
      if (pkg.has_super_early) {
        if (!pkg.super_early_price.trim()) {
          ctx.addIssue({ code: "custom", message: "errors.packagePriceRequired", path: ["packages", index, "super_early_price"] });
        }
        if (!/^[1-9]\d{0,4}$/.test(pkg.super_early_places.trim())) {
          ctx.addIssue({ code: "custom", message: "errors.placesFormat", path: ["packages", index, "super_early_places"] });
        }
      }
      if (pkg.has_early) {
        if (!pkg.early_price.trim()) {
          ctx.addIssue({ code: "custom", message: "errors.packagePriceRequired", path: ["packages", index, "early_price"] });
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(pkg.early_until)) {
          ctx.addIssue({ code: "custom", message: "errors.untilRequired", path: ["packages", index, "early_until"] });
        }
      }
    });
  });

export type EventFormValues = z.infer<typeof eventFormSchema>;

export function emptyEventForm(): EventFormValues {
  return {
    type: undefined as unknown as EventType,
    start: "",
    end: "",
    slug: "",
    status: "draft",
    location: "",
    external_url: "",
    registration_mode: "none",
    registration_url: "",
    packages: [],
    private_lesson: false,
    image_path: null,
    latitude: null,
    longitude: null,
    title: emptyTexts(),
    summary: emptyTexts(),
    content: emptyTexts(),
  };
}

const textsFrom = (value: I18nText | null): TextByLanguage => ({ ...emptyTexts(), ...(value ?? {}) });

/** Only filled languages are stored; an all-empty field becomes null. */
function textsTo(value: TextByLanguage): I18nText | null {
  const filled = Object.fromEntries(
    LANGUAGES.map((lng) => [lng, value[lng].trim()]).filter(([, text]) => text !== ""),
  ) as Partial<Record<Locale, string>>;
  return filled.ro ? (filled as I18nText) : null;
}

export function formFromEvent(event: EventRow): EventFormValues {
  return {
    type: event.type,
    start: toBucharestInput(event.start_at),
    end: toBucharestInput(event.end_at),
    slug: event.slug,
    status: event.status,
    location: event.location ?? "",
    external_url: event.external_url ?? "",
    registration_mode: event.registration_form ? "form" : event.registration_url ? "link" : "none",
    registration_url: event.registration_url ?? "",
    packages: (event.registration_form?.packages ?? []).map(packageFormFrom),
    private_lesson: Boolean(event.registration_form?.private_lesson),
    image_path: event.image_path,
    latitude: event.latitude ?? null,
    longitude: event.longitude ?? null,
    title: textsFrom(event.title),
    summary: textsFrom(event.summary),
    content: textsFrom(event.content),
  };
}

export type EventPayload = Pick<
  EventRow,
  | "type"
  | "start_at"
  | "end_at"
  | "slug"
  | "status"
  | "location"
  | "latitude"
  | "longitude"
  | "external_url"
  | "registration_url"
  | "registration_form"
  | "image_path"
  | "title"
  | "summary"
  | "content"
>;

function registrationFormFrom(values: EventFormValues): RegistrationForm | null {
  if (values.registration_mode !== "form") return null;
  const form: RegistrationForm = { packages: values.packages.map(packageFrom) };
  if (values.private_lesson) form.private_lesson = true;
  return form;
}

export function eventFromForm(values: EventFormValues): EventPayload {
  return {
    type: values.type,
    start_at: fromBucharestInput(values.start),
    end_at: fromBucharestInput(values.end),
    slug: values.slug,
    status: values.status,
    location: values.location.trim() || null,
    external_url: values.external_url.trim() || null,
    registration_url: values.registration_mode === "link" ? values.registration_url.trim() || null : null,
    registration_form: registrationFormFrom(values),
    image_path: values.image_path,
    // A point is stored only as a pair.
    latitude: values.latitude !== null && values.longitude !== null ? values.latitude : null,
    longitude: values.latitude !== null && values.longitude !== null ? values.longitude : null,
    title: textsTo(values.title) as I18nText,
    summary: textsTo(values.summary),
    content: textsTo(values.content),
  };
}

/** Which languages already have a title (shown as "translated / missing" on the tabs). */
export const translatedLanguages = (values: Pick<EventFormValues, "title">) =>
  LANGUAGES.filter((lng) => values.title[lng].trim() !== "");
