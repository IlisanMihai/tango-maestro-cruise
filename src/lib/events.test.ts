import { describe, expect, it } from "vitest";
import { formatEventDates, googleCalendarUrl, hasEnded, isEventType, localizedText, mapsUrl, parseEventTypes } from "./events";

describe("localizedText", () => {
  const text = { ro: "Milonga de toamnă", en: "Autumn milonga", hu: "  " };

  it("uses the requested language", () => {
    expect(localizedText(text, "en")).toBe("Autumn milonga");
  });

  it("falls back to Romanian when missing or blank", () => {
    expect(localizedText(text, "es")).toBe("Milonga de toamnă");
    expect(localizedText(text, "hu")).toBe("Milonga de toamnă");
    expect(localizedText(null, "en")).toBe("");
  });
});

describe("formatEventDates (Romanian time)", () => {
  it("shows day and hours for an evening that ends after midnight", () => {
    // 23 May 2026, 21:00–02:00 in Bucharest (UTC+3)
    const text = formatEventDates("2026-05-23T18:00:00Z", "2026-05-23T23:00:00Z", "ro");
    expect(text).toContain("23 mai 2026");
    expect(text).toContain("21:00");
    expect(text).toContain("02:00");
  });

  it("shows a date range for a multi-day event", () => {
    const text = formatEventDates("2026-05-23T10:00:00Z", "2026-05-24T14:45:00Z", "en");
    expect(text).toMatch(/23\s*[–-]\s*24 May 2026/);
  });

  it("shows only the start time when start equals end", () => {
    const text = formatEventDates("2026-11-07T19:00:00Z", "2026-11-07T19:00:00Z", "ro");
    expect(text).toContain("21:00");
    expect(text).not.toContain("–");
  });
});

describe("googleCalendarUrl / hasEnded", () => {
  const event = {
    id: "1",
    slug: "milonga",
    type: "milonga" as const,
    start_at: "2026-11-07T19:00:00Z",
    end_at: "2026-11-07T23:30:00Z",
    title: { ro: "Milonga", en: "Milonga EN" },
    summary: { ro: "Descriere" },
    content: null,
    location: "Oradea",
    latitude: null,
    longitude: null,
    image_path: null,
    external_url: null,
    registration_url: null,
    registration_form: null,
    status: "published" as const,
    created_by: null,
    created_at: "",
    updated_at: "",
  };

  it("builds a Google Calendar link with UTC times, place and page URL", () => {
    const url = new URL(googleCalendarUrl(event, "en", "https://oradeatango.ro/en/events/milonga"));
    expect(url.hostname).toBe("calendar.google.com");
    expect(url.searchParams.get("text")).toBe("Milonga EN");
    expect(url.searchParams.get("dates")).toBe("20261107T190000Z/20261107T233000Z");
    expect(url.searchParams.get("location")).toBe("Oradea");
    expect(url.searchParams.get("details")).toContain("https://oradeatango.ro/en/events/milonga");
  });

  it("knows when an event is over", () => {
    expect(hasEnded(event, new Date("2026-11-08T00:00:00Z"))).toBe(true);
    expect(hasEnded(event, new Date("2026-11-07T22:00:00Z"))).toBe(false);
  });

  it("recognises event types", () => {
    expect(isEventType("milonga")).toBe(true);
    expect(isEventType("party")).toBe(false);
  });

  it("parses several types from the URL, dropping unknown ones", () => {
    expect(parseEventTypes("practica,milonga,party")).toEqual(["milonga", "practica"]);
    expect(parseEventTypes("")).toEqual([]);
    expect(parseEventTypes(null)).toEqual([]);
  });
});

describe("mapsUrl", () => {
  it("opens the exact point when the event has one", () => {
    expect(mapsUrl({ location: "Oradea", latitude: 47.0631, longitude: 21.9372 })).toBe(
      "https://www.google.com/maps/search/?api=1&query=47.0631%2C21.9372",
    );
  });

  it("searches the address otherwise", () => {
    expect(mapsUrl({ location: "Strada Sovata 1B, Oradea", latitude: null, longitude: null })).toBe(
      "https://www.google.com/maps/search/?api=1&query=Strada%20Sovata%201B%2C%20Oradea",
    );
  });
});
