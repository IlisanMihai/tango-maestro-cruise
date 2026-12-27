import { afterEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
vi.mock("@emailjs/browser", () => ({ default: { send } }));

const { EmailError, SheetError, buildSubmission, hasRegistrationForm, sendsEmail, submitRegistration } = await import(
  "./registration"
);

const event = {
  id: "8f1c2d3e-0000-4000-a000-000000000001",
  slug: "weekend-cu-carolina",
  title: { ro: "Weekend cu Carolina", en: "Weekend with Carolina" },
  start_at: "2026-11-07T10:00:00Z",
  end_at: "2026-11-08T20:00:00Z",
  location: "Oradea",
};
const form = {
  packages: [
    { name: "Full pass", price: "300 lei" },
    { name: "Milonga pass", price: "60 lei" },
  ],
};
const sheetOnly = {
  sheet_url: "https://script.google.com/macros/s/abc/exec",
  emailjs_service_id: null,
  emailjs_template_id: null,
  emailjs_public_key: null,
};
const withEmail = { ...sheetOnly, emailjs_service_id: "service_x", emailjs_template_id: "template_x", emailjs_public_key: "key_x" };
const std = { tier: "standard" as const, price: "60 lei" };
const input = { name: " Ana Pop ", email: "ana@example.com ", phone: "", packageIndex: 1 };

afterEach(() => {
  vi.unstubAllGlobals();
  send.mockReset();
});

describe("registration", () => {
  it("builds the data sent to the Sheet and EmailJS", () => {
    const data = buildSubmission(event, form, input, "en", "https://oradeatango.ro/en/events/weekend-cu-carolina", { tier: "early", price: "50 lei" }, new Date("2026-10-01T08:00:00Z"));
    expect(data).toMatchObject({
      event_id: "8f1c2d3e-0000-4000-a000-000000000001",
      event: "weekend-cu-carolina",
      event_title: "Weekend cu Carolina",
      event_location: "Oradea",
      name: "Ana Pop",
      email: "ana@example.com",
      package: "Milonga pass",
      price: "50 lei",
      price_tier: "Early bird",
      private_lesson: "",
      language: "en",
      submitted_at: "2026-10-01T08:00:00.000Z",
    });
    expect(data.event_date).not.toBe("");
  });

  it("sends Da / Nu for the private lesson only when the event offers it", () => {
    const url = "https://oradeatango.ro/events/weekend-cu-carolina";
    const priced = { tier: "standard" as const, price: "60 lei" };
    const withLesson = { ...form, private_lesson: true };
    expect(buildSubmission(event, withLesson, { ...input, privateLesson: true }, "ro", url, priced).private_lesson).toBe("Da");
    expect(buildSubmission(event, withLesson, input, "ro", url, priced).private_lesson).toBe("Nu");
    expect(buildSubmission(event, form, { ...input, privateLesson: true }, "ro", url, priced).private_lesson).toBe("");
  });

  it("writes to the Sheet, then sends the email from the creator's own EmailJS account", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null));
    vi.stubGlobal("fetch", fetchMock);
    const data = buildSubmission(event, form, input, "ro", "https://oradeatango.ro/events/x", std);
    await expect(submitRegistration(withEmail, data)).resolves.toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(sheetOnly.sheet_url, expect.objectContaining({ method: "POST", body: JSON.stringify(data) }));
    expect(send).toHaveBeenCalledWith(
      "service_x",
      "template_x",
      { ...data, is_ro: true, is_en: false, is_hu: false, is_es: false, is_sk: false },
      "key_x",
    );
  });

  it("sends no email when the creator set up no EmailJS account", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null)));
    await expect(submitRegistration(sheetOnly, buildSubmission(event, form, input, "ro", "x", std))).resolves.toBe(false);
    expect(send).not.toHaveBeenCalled();
    expect(sendsEmail(sheetOnly)).toBe(false);
    expect(sendsEmail({ ...withEmail, emailjs_public_key: " " })).toBe(false);
    expect(sendsEmail(withEmail)).toBe(true);
  });

  it("tells a failed Sheet apart from a failed email", async () => {
    const data = buildSubmission(event, form, input, "ro", "x", std);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await expect(submitRegistration(withEmail, data)).rejects.toBeInstanceOf(SheetError);
    expect(send).not.toHaveBeenCalled();

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null)));
    send.mockRejectedValueOnce({ status: 412, text: "Gmail_API: Invalid grant" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(submitRegistration(withEmail, data)).rejects.toBeInstanceOf(EmailError);
  });

  it("knows when an event uses the site form", () => {
    expect(hasRegistrationForm({ registration_form: form })).toBe(true);
    expect(hasRegistrationForm({ registration_form: null })).toBe(false);
    expect(hasRegistrationForm({ registration_form: { packages: [] } })).toBe(false);
  });
});
