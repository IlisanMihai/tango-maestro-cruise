import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18n from "@/i18n";
import type { EventRow } from "@/lib/supabase";

const fetchEventBySlug = vi.hoisted(() => vi.fn());
const submitRegistration = vi.hoisted(() => vi.fn());
const fetchEventRegistrationSettings = vi.hoisted(() => vi.fn());
const claimRegistrationPrice = vi.hoisted(() => vi.fn());
const fetchPriceStatus = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabaseConfig", () => ({ isSupabaseConfigured: true, supabaseUrl: "https://example.supabase.co" }));
vi.mock("@/lib/events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/events")>()),
  fetchEventBySlug,
}));
vi.mock("@/lib/registration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/registration")>()),
  submitRegistration,
  fetchEventRegistrationSettings,
  claimRegistrationPrice,
  fetchPriceStatus,
}));
vi.mock("@/components/PageHeader", () => ({ default: () => null }));
vi.mock("@/components/Footer", () => ({ default: () => null }));

const { default: EventRegisterPage } = await import("./EventRegisterPage");

const event = (overrides: Partial<EventRow> = {}): EventRow => ({
  id: "1",
  slug: "weekend",
  type: "workshop",
  start_at: "2099-11-07T10:00:00Z",
  end_at: "2099-11-08T20:00:00Z",
  title: { ro: "Weekend de tango", en: "Tango weekend" },
  summary: null,
  content: null,
  location: "Oradea",
  latitude: null,
  longitude: null,
  image_path: null,
  external_url: null,
  registration_url: null,
  registration_form: {
    packages: [
      { name: "Full pass", price: "300 lei" },
      { name: "Milonga pass", price: "60 lei" },
    ],
  },
  status: "published",
  created_by: null,
  created_at: "",
  updated_at: "",
  ...overrides,
});

const settings = {
  sheet_url: "https://script.google.com/macros/s/abc/exec",
  emailjs_service_id: "service_x",
  emailjs_template_id: "template_x",
  emailjs_public_key: "key_x",
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/events/weekend/register"]}>
        <Routes>
          <Route path="/events/:slug/register" element={<EventRegisterPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("EventRegisterPage", () => {
  beforeEach(async () => {
    fetchEventBySlug.mockReset();
    submitRegistration.mockReset();
    fetchEventRegistrationSettings.mockReset();
    fetchEventRegistrationSettings.mockResolvedValue(settings);
    claimRegistrationPrice.mockReset();
    claimRegistrationPrice.mockImplementation(async (_e: string, _p: string, tier: string) => ({
      tier,
      price: tier === "standard" ? "60 lei" : "?",
      claimed: true,
    }));
    fetchPriceStatus.mockReset();
    fetchPriceStatus.mockResolvedValue({});
    await i18n.changeLanguage("ro");
  });

  it("shows the packages with prices and sends the chosen one", async () => {
    fetchEventBySlug.mockResolvedValue(event());
    submitRegistration.mockResolvedValue(true);
    renderPage();
    expect(await screen.findByText("Weekend de tango")).toBeInTheDocument();
    expect(screen.getByText("300 lei")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Nume complet"), { target: { value: "Ana Pop" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ana@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Trimite înregistrarea" }));
    expect(await screen.findByText("Alege un pachet.")).toBeInTheDocument();
    expect(submitRegistration).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText(/Milonga pass/));
    fireEvent.click(screen.getByRole("button", { name: "Trimite înregistrarea" }));
    expect(await screen.findByText("Mulțumim, te-ai înregistrat!")).toBeInTheDocument();
    expect(submitRegistration).toHaveBeenCalledWith(
      settings,
      expect.objectContaining({ name: "Ana Pop", package: "Milonga pass", price: "60 lei", event: "weekend", event_id: "1" }),
    );
  });

  it("offers the private lesson checkbox only when the event enables it", async () => {
    fetchEventBySlug.mockResolvedValue(event());
    const first = renderPage();
    await screen.findByText("Weekend de tango");
    expect(screen.queryByLabelText("Doresc și o oră privată")).toBeNull();
    first.unmount();

    fetchEventBySlug.mockResolvedValue(
      event({ registration_form: { packages: [{ name: "Full pass", price: "300 lei" }], private_lesson: true } }),
    );
    submitRegistration.mockResolvedValue(true);
    renderPage();
    fireEvent.click(await screen.findByLabelText("Doresc și o oră privată"));
    fireEvent.change(screen.getByLabelText("Nume complet"), { target: { value: "Ana Pop" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ana@example.com" } });
    fireEvent.click(screen.getByLabelText(/Full pass/));
    fireEvent.click(screen.getByRole("button", { name: "Trimite înregistrarea" }));
    expect(await screen.findByText("Mulțumim, te-ai înregistrat!")).toBeInTheDocument();
    expect(submitRegistration).toHaveBeenCalledWith(settings, expect.objectContaining({ private_lesson: "Da" }));
  });

  it("does not mention an email when the creator set up none", async () => {
    fetchEventBySlug.mockResolvedValue(event());
    fetchEventRegistrationSettings.mockResolvedValue({ ...settings, emailjs_service_id: null, emailjs_template_id: null, emailjs_public_key: null });
    submitRegistration.mockResolvedValue(false);
    renderPage();
    await screen.findByText("Weekend de tango");
    expect(screen.queryByText(/email de confirmare/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Nume complet"), { target: { value: "Ana Pop" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ana@example.com" } });
    fireEvent.click(screen.getByLabelText(/Full pass/));
    fireEvent.click(screen.getByRole("button", { name: "Trimite înregistrarea" }));
    expect(await screen.findByText("Am primit înregistrarea ta. Organizatorul te va contacta cu detaliile.")).toBeInTheDocument();
  });

  it("is closed when the creator has no Google Sheet set", async () => {
    fetchEventBySlug.mockResolvedValue(event());
    fetchEventRegistrationSettings.mockResolvedValue(null);
    renderPage();
    expect(await screen.findByText("Înregistrările online nu sunt disponibile momentan pentru acest eveniment.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Trimite înregistrarea" })).toBeNull();
  });

  it("shows the price that applies now and asks to confirm when it changed", async () => {
    fetchEventBySlug.mockResolvedValue(
      event({
        registration_form: {
          packages: [
            {
              id: "full",
              name: "Full pass",
              price: "120 €",
              super_early: { price: "80 €", places: 10 },
              early: { price: "100 €", until: "2099-01-01" },
            },
          ],
        },
      }),
    );
    fetchPriceStatus.mockResolvedValue({ full: 9 });
    renderPage();
    expect(await screen.findByText("80 €")).toBeInTheDocument();
    expect(screen.getByText(/locuri rămase la acest preț: 1/)).toBeInTheDocument();

    // Someone took the last place meanwhile: the database answers with early bird, not counted.
    claimRegistrationPrice.mockResolvedValueOnce({ tier: "early", price: "100 €", claimed: false });
    fireEvent.change(screen.getByLabelText("Nume complet"), { target: { value: "Ana Pop" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ana@example.com" } });
    fireEvent.click(screen.getByLabelText(/Full pass/));
    fireEvent.click(screen.getByRole("button", { name: "Trimite înregistrarea" }));
    expect(await screen.findByText(/acum este 100 € \(Early bird\)/)).toBeInTheDocument();
    expect(submitRegistration).not.toHaveBeenCalled();

    claimRegistrationPrice.mockResolvedValueOnce({ tier: "early", price: "100 €", claimed: true });
    submitRegistration.mockResolvedValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Trimite înregistrarea" }));
    expect(await screen.findByText("Mulțumim, te-ai înregistrat!")).toBeInTheDocument();
    expect(claimRegistrationPrice).toHaveBeenLastCalledWith("1", "full", "early");
    expect(submitRegistration).toHaveBeenCalledWith(
      settings,
      expect.objectContaining({ price: "100 €", price_tier: "Early bird", package: "Full pass" }),
    );
  });

  it("closes registration once the event is over", async () => {
    fetchEventBySlug.mockResolvedValue(event({ start_at: "2020-01-01T10:00:00Z", end_at: "2020-01-01T12:00:00Z" }));
    renderPage();
    expect(await screen.findByText("Înregistrările pentru acest eveniment s-au încheiat.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Trimite înregistrarea" })).toBeNull();
  });

  it("is a 404 for events without the site form", async () => {
    fetchEventBySlug.mockResolvedValue(event({ registration_form: null }));
    renderPage();
    expect(await screen.findByText("404")).toBeInTheDocument();
  });
});
