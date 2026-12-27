import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ArrowLeft, CalendarDays, CheckCircle2, Loader2, MapPin } from "lucide-react";
import PageHeader from "@/components/PageHeader";
import Footer from "@/components/Footer";
import NotFound from "@/pages/NotFound";
import { eventImageUrl, fetchEventBySlug, formatEventDates, hasEnded, localizedText } from "@/lib/events";
import {
  EmailError,
  buildSubmission,
  canTakeRegistrations,
  claimRegistrationPrice,
  fetchEventRegistrationSettings,
  fetchPriceStatus,
  hasRegistrationForm,
  sendsEmail,
  submitRegistration,
  type RegistrationInput,
} from "@/lib/registration";
import { TIER_LABELS, currentPrice, packageKey, type CurrentPrice, type PriceTier } from "@/lib/pricing";
import type { RegistrationPackage } from "@/lib/supabase";
import { isSupabaseConfigured } from "@/lib/supabaseConfig";
import { setPageMetadata } from "@/lib/utils";
import { useLocalizedPath } from "@/i18n/useLocalizedPath";
import { DEFAULT_LANGUAGE, INTL_LOCALES, SITE_URL, isLanguage } from "@/i18n/languages";
import defaultEventImage from "@/assets/hero-mobile.webp";

const inputClass =
  "w-full bg-secondary/50 border border-gold/15 rounded-sm px-4 py-3 font-body text-base md:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-gold/40 transition-colors";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** done: email sent; saved: no email set up; doneNoEmail: the email failed. */
type Status = "idle" | "sending" | "done" | "saved" | "doneNoEmail" | "error";

const EventRegisterPage = () => {
  const { slug = "" } = useParams();
  const { t, i18n } = useTranslation();
  const localize = useLocalizedPath();
  const language = isLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE;

  const query = useQuery({
    queryKey: ["event", slug],
    queryFn: () => fetchEventBySlug(slug),
    enabled: isSupabaseConfigured && slug !== "",
    retry: false,
  });
  const event = query.data;
  const form = event?.registration_form ?? null;

  // Sheet and email of whoever created the event.
  const settingsQuery = useQuery({
    queryKey: ["event", "registration-settings", event?.id],
    queryFn: () => fetchEventRegistrationSettings(event!.id),
    enabled: Boolean(event?.id && form),
    retry: false,
  });
  const settings = settingsQuery.data ?? null;
  const available = canTakeRegistrations(settings);

  // Used super early bird places, only needed when a package has them.
  const hasPlaces = Boolean(form?.packages.some((pkg) => pkg.super_early));
  const statusQuery = useQuery({
    queryKey: ["event", "registration-prices", event?.id],
    queryFn: () => fetchPriceStatus(event!.id),
    enabled: Boolean(event?.id && hasPlaces),
    retry: false,
  });
  // Price confirmed by the database after it changed while the visitor was on the page.
  const [overrides, setOverrides] = useState<Record<string, { tier: PriceTier; price: string }>>({});
  const priceOf = (pkg: RegistrationPackage): CurrentPrice =>
    overrides[packageKey(pkg)] ?? currentPrice(pkg, statusQuery.data?.[packageKey(pkg)] ?? 0);
  const formatDay = (day: string) =>
    new Intl.DateTimeFormat(INTL_LOCALES[language], { day: "numeric", month: "long", timeZone: "UTC" }).format(
      new Date(`${day}T12:00:00Z`),
    );

  const [input, setInput] = useState<RegistrationInput>({ name: "", email: "", phone: "", packageIndex: -1 });
  // Hidden field that people never see; bots fill it in.
  const [trap, setTrap] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [problem, setProblem] = useState<string | null>(null);

  const title = event ? localizedText(event.title, language) : "";
  const image = (event && eventImageUrl(event.image_path)) ?? defaultEventImage;
  const eventPath = localize(`/events/${slug}`);
  const pageUrl = SITE_URL + localize(`/events/${slug}/register`);

  useEffect(() => {
    if (!event) return;
    setPageMetadata({
      title: `${t("registration.title")}: ${title} | Tango Oradea`,
      description: localizedText(event.summary, language).slice(0, 200),
      image: eventImageUrl(event.image_path) ?? `${SITE_URL}/og-image.jpg`,
      url: pageUrl,
      type: "article",
    });
  }, [event, title, language, pageUrl, t]);

  if (query.isSuccess && (!event || !hasRegistrationForm(event))) return <NotFound />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!event || !form || !settings) return;
    if (!input.name.trim() || !EMAIL_PATTERN.test(input.email.trim())) {
      setProblem(t("registration.errorRequired"));
      return;
    }
    if (input.packageIndex < 0) {
      setProblem(t("registration.errorPackage"));
      return;
    }
    setProblem(null);
    if (trap) {
      setStatus("done");
      return;
    }
    setStatus("sending");
    try {
      const pkg = form.packages[input.packageIndex];
      const shown = priceOf(pkg);
      const claim = await claimRegistrationPrice(event.id, packageKey(pkg), shown.tier);
      if (!claim.claimed) {
        // The price changed (last cheap place taken, date passed): show it and let the visitor confirm.
        setOverrides((o) => ({ ...o, [packageKey(pkg)]: { tier: claim.tier, price: claim.price } }));
        void statusQuery.refetch();
        setProblem(t("registration.priceChanged", { package: pkg.name, price: claim.price, tier: TIER_LABELS[claim.tier] }));
        setStatus("idle");
        return;
      }
      const emailed = await submitRegistration(
        settings,
        buildSubmission(event, form, input, language, SITE_URL + eventPath, { tier: claim.tier, price: claim.price }),
      );
      setStatus(emailed ? "done" : "saved");
    } catch (error) {
      setStatus(error instanceof EmailError ? "doneNoEmail" : "error");
    }
  };

  const ended = event ? hasEnded(event) : false;

  return (
    <>
      <PageHeader />
      <main className="pb-16 md:pb-24">
        <div className="max-w-content mx-auto px-6 pt-6">
          <Link
            to={eventPath}
            className="inline-flex items-center gap-2 font-body text-sm text-muted-foreground hover:text-gold transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t("registration.back")}
          </Link>
        </div>

        {(!isSupabaseConfigured || query.isError) && (
          <div className="max-w-content mx-auto px-6 py-16 text-center" role="alert">
            <p className="mb-4 font-body text-muted-foreground">{t("events.error")}</p>
            <button
              type="button"
              onClick={() => query.refetch()}
              className="border border-gold/40 px-6 py-3 font-body text-sm text-parchment rounded-sm hover:border-gold/70"
            >
              {t("events.retry")}
            </button>
          </div>
        )}

        {(query.isPending || (form && (settingsQuery.isPending || (hasPlaces && statusQuery.isPending)))) &&
          isSupabaseConfigured &&
          !query.isError && (
          <div className="max-w-lg mx-auto px-6 pt-8" aria-busy="true">
            <div className="h-10 w-2/3 animate-pulse rounded-sm bg-secondary/40" />
            <div className="mt-6 h-64 w-full animate-pulse rounded-sm bg-secondary/40" />
          </div>
        )}

        {event && form && !settingsQuery.isPending && !(hasPlaces && statusQuery.isPending) && (
          <div className="max-w-content mx-auto px-6">
            <div className="mx-auto max-w-lg pt-8">
              <div className="mb-6 aspect-[16/9] w-full overflow-hidden rounded-sm bg-secondary/40">
                <img src={image} alt="" className="h-full w-full object-cover" />
              </div>
              <p className="mb-3 font-body text-sm font-medium uppercase tracking-[0.2em] text-primary">
                {t("registration.title")}
              </p>
              <h1 className="mb-4 font-display text-3xl md:text-4xl font-semibold leading-tight text-parchment">
                {title}
              </h1>
              <ul className="mb-8 space-y-2 font-body text-base text-foreground/90">
                <li className="flex gap-3">
                  <CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-gold" aria-hidden="true" />
                  <span className="first-letter:uppercase">{formatEventDates(event.start_at, event.end_at, language)}</span>
                </li>
                {event.location && (
                  <li className="flex gap-3">
                    <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-gold" aria-hidden="true" />
                    <span>{event.location}</span>
                  </li>
                )}
              </ul>

              {ended || !available ? (
                <p className="rounded-sm border border-gold/20 bg-secondary/40 px-4 py-3 font-body text-sm text-muted-foreground">
                  {ended ? t("registration.closed") : t("registration.unavailable")}
                </p>
              ) : status === "done" || status === "saved" || status === "doneNoEmail" ? (
                <div role="status" className="rounded-sm border border-primary/40 bg-secondary/40 px-5 py-6 text-center">
                  <CheckCircle2 className="mx-auto mb-3 h-8 w-8 text-primary" aria-hidden="true" />
                  <p className="mb-2 font-display text-2xl text-parchment">{t("registration.successTitle")}</p>
                  <p className="font-body text-sm text-foreground/80">
                    {status === "done"
                      ? t("registration.successText")
                      : status === "saved"
                        ? t("registration.successSaved")
                        : t("registration.successNoEmail")}
                  </p>
                </div>
              ) : (
                <form onSubmit={onSubmit} noValidate className="space-y-5">
                  <input
                    type="text"
                    autoComplete="name"
                    placeholder={t("registration.name")}
                    aria-label={t("registration.name")}
                    value={input.name}
                    onChange={(e) => setInput({ ...input, name: e.target.value })}
                    className={inputClass}
                    maxLength={100}
                    required
                  />
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder={t("registration.email")}
                    aria-label={t("registration.email")}
                    value={input.email}
                    onChange={(e) => setInput({ ...input, email: e.target.value })}
                    className={inputClass}
                    maxLength={255}
                    required
                  />
                  <input
                    type="tel"
                    autoComplete="tel"
                    placeholder={t("registration.phone")}
                    aria-label={t("registration.phone")}
                    value={input.phone}
                    onChange={(e) => setInput({ ...input, phone: e.target.value })}
                    className={inputClass}
                    maxLength={20}
                  />
                  <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    className="hidden"
                    value={trap}
                    onChange={(e) => setTrap(e.target.value)}
                  />

                  <fieldset>
                    <legend className="mb-3 font-body text-sm text-foreground/80">{t("registration.choosePackage")}</legend>
                    <div className="space-y-2">
                      {form.packages.map((pkg, index) => {
                        const now = priceOf(pkg);
                        return (
                        <label
                          key={index}
                          className={`flex cursor-pointer items-center justify-between gap-4 rounded-sm border px-4 py-3 font-body transition-colors ${
                            input.packageIndex === index
                              ? "border-primary bg-primary/10"
                              : "border-gold/15 bg-secondary/50 hover:border-gold/40"
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="package"
                              className="accent-[hsl(var(--primary))]"
                              checked={input.packageIndex === index}
                              onChange={() => setInput({ ...input, packageIndex: index })}
                            />
                            <span className="text-foreground">{pkg.name}</span>
                          </span>
                          <span className="flex flex-col items-end text-right">
                            <span className="whitespace-nowrap text-gold">
                              {now.tier !== "standard" && (
                                <s className="mr-2 text-sm text-muted-foreground">{pkg.price}</s>
                              )}
                              {now.price}
                            </span>
                            {now.tier !== "standard" && (
                              <span className="text-xs text-primary">
                                {TIER_LABELS[now.tier]}
                                {now.placesLeft !== undefined &&
                                  ` · ${t("registration.placesLeft", { places: now.placesLeft })}`}
                                {now.until && ` · ${t("registration.until", { date: formatDay(now.until) })}`}
                              </span>
                            )}
                          </span>
                        </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  {form.private_lesson && (
                    <label className="flex cursor-pointer items-center gap-3 font-body text-sm text-foreground">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[hsl(var(--primary))]"
                        checked={Boolean(input.privateLesson)}
                        onChange={(e) => setInput({ ...input, privateLesson: e.target.checked })}
                      />
                      {t("registration.privateLesson")}
                    </label>
                  )}

                  {(problem || status === "error") && (
                    <p role="alert" className="font-body text-sm text-destructive">
                      {problem ?? t("registration.errorSend")}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={status === "sending"}
                    className="w-full bg-primary text-primary-foreground py-4 font-body text-base md:text-sm font-medium tracking-wide rounded-sm hover:brightness-125 transition-all disabled:opacity-60"
                  >
                    {status === "sending" ? (
                      <span className="flex items-center justify-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        {t("registration.sending")}
                      </span>
                    ) : (
                      t("registration.submit")
                    )}
                  </button>

                  <p className="font-body text-sm md:text-xs text-muted-foreground text-center">
                    {sendsEmail(settings) ? `${t("registration.note")} ` : `${t("registration.noteContact")} `}
                    <a href="mailto:oradeatango@gmail.com" className="text-gold hover:text-gold/80 transition-colors">
                      oradeatango@gmail.com
                    </a>
                  </p>
                </form>
              )}
            </div>
          </div>
        )}
      </main>
      <Footer />
    </>
  );
};

export default EventRegisterPage;
