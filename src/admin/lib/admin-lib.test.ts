import { describe, expect, it } from "vitest";
import i18n from "@/i18n";
import "../i18n"; // registers the admin translations
import { fromBucharestInput, toBucharestInput } from "./datetime";
import { slugify, SLUG_PATTERN } from "./slug";
import {
  emptyEventForm,
  emptyPackage,
  eventFormSchema,
  eventFromForm,
  formFromEvent,
  type EventFormValues,
  type PackageFormValues,
} from "./eventForm";
import { EVENT_TYPE_OPTIONS } from "./labels";
import { shortSummary } from "./text";
import { registrationSettingsErrors } from "./registrationSettings";
import type { EventRow } from "@/lib/supabase";

describe("Romanian time in the form", () => {
  it("converts summer time (UTC+3)", () => {
    expect(fromBucharestInput("2026-05-23T21:00")).toBe("2026-05-23T18:00:00.000Z");
    expect(toBucharestInput("2026-05-23T18:00:00Z")).toBe("2026-05-23T21:00");
  });

  it("converts winter time (UTC+2)", () => {
    expect(fromBucharestInput("2026-12-05T21:00")).toBe("2026-12-05T19:00:00.000Z");
    expect(toBucharestInput("2026-12-05T19:00:00Z")).toBe("2026-12-05T21:00");
  });

  it("round-trips across the October clock change", () => {
    for (const value of ["2026-10-24T23:30", "2026-10-25T05:00", "2026-03-29T05:00"]) {
      expect(toBucharestInput(fromBucharestInput(value))).toBe(value);
    }
  });
});

describe("slugify", () => {
  it("drops diacritics and punctuation", () => {
    expect(slugify("Milonga de toamnă – ediția 2026!")).toBe("milonga-de-toamna-editia-2026");
    expect(slugify("  Șezătoare Țărănească  ")).toBe("sezatoare-taraneasca");
  });

  it("always matches the database rule (or is empty)", () => {
    for (const text of ["---", "Ápríl ÜNNEP", "a  b", "x".repeat(200)]) {
      const slug = slugify(text);
      expect(slug === "" || SLUG_PATTERN.test(slug)).toBe(true);
      expect(slug.length).toBeLessThanOrEqual(80);
    }
  });
});

const valid = (): EventFormValues => ({
  ...emptyEventForm(),
  type: "milonga",
  start: "2026-11-07T21:00",
  end: "2026-11-08T02:00",
  slug: "milonga-de-toamna",
  status: "published",
  title: { ro: "Milonga de toamnă", en: "Autumn milonga", hu: "", es: "", sk: "" },
});

// Validation messages are admin translation keys; read them as the Romanian admin shows them.
const errorsOf = (values: EventFormValues, lng: "ro" | "en" = "ro") => {
  const result = eventFormSchema.safeParse(values);
  return result.success ? [] : result.error.issues.map((issue) => i18n.t(issue.message as "errors.typeRequired", { ns: "admin", lng }));
};

describe("event form validation", () => {
  it("accepts a complete form", () => {
    expect(errorsOf(valid())).toEqual([]);
  });

  it("requires the Romanian title, a type and both dates", () => {
    const messages = errorsOf({ ...emptyEventForm(), slug: "x" });
    expect(messages).toContain("Titlul în română este obligatoriu.");
    expect(messages).toContain("Alege tipul evenimentului.");
    expect(messages).toContain("Alege data și ora de început.");
  });

  it("rejects an end before the start", () => {
    expect(errorsOf({ ...valid(), end: "2026-11-07T20:00" })).toContain("Sfârșitul nu poate fi înainte de început.");
    expect(errorsOf({ ...valid(), end: "2026-11-07T20:00" }, "en")).toContain("The end cannot be before the start.");
  });

  it("rejects a translation without the Romanian text", () => {
    const values = valid();
    values.summary = { ...values.summary, en: "Only English" };
    expect(errorsOf(values)).toContain("Completează și descrierea scurtă în română.");
  });

  it("rejects bad slugs and links", () => {
    expect(errorsOf({ ...valid(), slug: "Milonga Toamnă" })[0]).toMatch(/litere mici/);
    expect(errorsOf({ ...valid(), external_url: "facebook.com/x" })).toContain("Linkul trebuie să înceapă cu https://");
  });
});

describe("registration settings", () => {
  it("stores nothing when there is no registration", () => {
    const payload = eventFromForm({ ...valid(), registration_url: "https://forms.gle/x" });
    expect(payload).toMatchObject({ registration_url: null, registration_form: null });
  });

  it("stores only the link in link mode", () => {
    const payload = eventFromForm({ ...valid(), registration_mode: "link", registration_url: " https://forms.gle/x " });
    expect(payload).toMatchObject({ registration_url: "https://forms.gle/x", registration_form: null });
    expect(errorsOf({ ...valid(), registration_mode: "link" })).toContain(
      "Adaugă linkul de înregistrare sau alege „Fără înregistrare”.",
    );
  });

  const pkg = (fields: Partial<PackageFormValues>): PackageFormValues => ({ ...emptyPackage(), ...fields });

  it("checks the site form packages", () => {
    const messages = errorsOf({ ...valid(), registration_mode: "form", packages: [pkg({ price: "300 lei" })] });
    expect(messages).toContain("Scrie numele pachetului.");
    expect(errorsOf({ ...valid(), registration_mode: "form" })).toContain("Adaugă cel puțin un pachet.");
  });

  it("checks the price steps only when they are ticked", () => {
    const base = pkg({ name: "Full pass", price: "120 €", super_early_places: "zece" });
    expect(errorsOf({ ...valid(), registration_mode: "form", packages: [base] })).toEqual([]);
    const messages = errorsOf({
      ...valid(),
      registration_mode: "form",
      packages: [{ ...base, has_super_early: true, super_early_price: "80 €", has_early: true, early_price: "100 €" }],
    });
    expect(messages).toContain("Scrie un număr de locuri (1 sau mai mult).");
    expect(messages).toContain("Alege data până la care e valabil.");
  });

  it("stores the packages with their price steps and reads them back", () => {
    const values: EventFormValues = {
      ...valid(),
      registration_mode: "form",
      registration_url: "https://forms.gle/old",
      packages: [
        pkg({
          id: "p1",
          name: " Full pass ",
          price: "120 €",
          has_super_early: true,
          super_early_price: "80 €",
          super_early_places: "10",
          has_early: true,
          early_price: "100 €",
          early_until: "2027-03-01",
          // ignored while not ticked
        }),
        pkg({ id: "p2", name: "Milonga pass", price: "60 lei", early_price: "50 lei" }),
      ],
    };
    expect(errorsOf(values)).toEqual([]);
    const payload = eventFromForm(values);
    expect(payload.registration_url).toBeNull();
    expect(payload.registration_form).toEqual({
      packages: [
        {
          id: "p1",
          name: "Full pass",
          price: "120 €",
          super_early: { price: "80 €", places: 10 },
          early: { price: "100 €", until: "2027-03-01" },
        },
        { id: "p2", name: "Milonga pass", price: "60 lei" },
      ],
    });
    const row = { ...payload, id: "1", created_by: null, created_at: "", updated_at: "" } as EventRow;
    const back = formFromEvent(row);
    expect(back.registration_mode).toBe("form");
    expect(back.packages[0]).toMatchObject({ id: "p1", has_super_early: true, super_early_places: "10", early_until: "2027-03-01" });
    expect(eventFromForm(back).registration_form).toEqual(payload.registration_form);
  });

  it("stores the private lesson option only when it is on", () => {
    const values = { ...valid(), registration_mode: "form" as const, packages: [pkg({ price: "300 lei" })] };
    expect(eventFromForm(values).registration_form).not.toHaveProperty("private_lesson");
    const payload = eventFromForm({ ...values, private_lesson: true });
    expect(payload.registration_form).toMatchObject({ private_lesson: true });
    const row = { ...payload, id: "1", created_by: null, created_at: "", updated_at: "" } as EventRow;
    expect(formFromEvent(row).private_lesson).toBe(true);
  });

  it("keeps the name as id for packages saved before ids existed", () => {
    const row = { ...eventFromForm(valid()), id: "1", created_by: null, created_at: "", updated_at: "" } as EventRow;
    row.registration_form = { packages: [{ name: "Full pass", price: "300 lei" }] };
    expect(formFromEvent(row).packages[0].id).toBe("Full pass");
  });
});

describe("registration settings (Contul meu)", () => {
  const ok = { sheet_url: "https://script.google.com/macros/s/abc/exec", service: "", template: "", key: "" };
  it("accepts a Sheet without email, or with a complete EmailJS account", () => {
    expect(registrationSettingsErrors(ok)).toEqual({});
    expect(registrationSettingsErrors({ ...ok, service: "service_1", template: "template_1", key: "k" })).toEqual({});
    expect(registrationSettingsErrors({ ...ok, sheet_url: "" })).toEqual({});
  });
  it("rejects a wrong script address and a half-filled EmailJS account", () => {
    expect(registrationSettingsErrors({ ...ok, sheet_url: "https://docs.google.com/spreadsheets/d/x" })).toEqual({
      sheet_url: "errors.sheetUrlFormat",
    });
    expect(registrationSettingsErrors({ ...ok, service: "service_1" })).toEqual({ emailjs: "errors.emailjsIncomplete" });
  });
});

describe("form <-> database row", () => {
  it("stores only filled languages and empty fields as null", () => {
    const payload = eventFromForm(valid());
    expect(payload.title).toEqual({ ro: "Milonga de toamnă", en: "Autumn milonga" });
    expect(payload.summary).toBeNull();
    expect(payload.location).toBeNull();
    expect(payload.start_at).toBe("2026-11-07T19:00:00.000Z");
  });

  it("stores a map point only as a complete pair", () => {
    expect(eventFromForm({ ...valid(), latitude: 47.06, longitude: 21.93 })).toMatchObject({ latitude: 47.06, longitude: 21.93 });
    expect(eventFromForm({ ...valid(), latitude: 47.06, longitude: null })).toMatchObject({ latitude: null, longitude: null });
  });

  it("round-trips an event", () => {
    const row = {
      ...eventFromForm(valid()),
      id: "1",
      created_by: "u",
      created_at: "",
      updated_at: "",
    } as EventRow;
    expect(formFromEvent(row)).toEqual(valid());
  });
});

it("type options use the same fixed order as the public filters", () => {
  expect(EVENT_TYPE_OPTIONS).toEqual(["curs", "practica", "milonga", "festival", "workshop", "maraton", "encuentro", "altul"]);
});

describe("shortSummary", () => {
  it("keeps short texts and squeezes spaces", () => {
    expect(shortSummary("  O seară\n\nde tango. ")).toBe("O seară de tango.");
  });

  it("cuts long texts at a sentence when it can", () => {
    const text = `${"Prima propoziție destul de lungă pentru card. ".repeat(5)}A doua parte care nu mai încape.`;
    const short = shortSummary(text, 150);
    expect(short.length).toBeLessThanOrEqual(150);
    expect(short.endsWith(".")).toBe(true);
  });

  it("otherwise cuts at a word and adds an ellipsis", () => {
    const short = shortSummary("cuvânt ".repeat(80), 100);
    expect(short.length).toBeLessThanOrEqual(101);
    expect(short.endsWith("cuvânt…")).toBe(true);
  });
});
