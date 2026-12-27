import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Loader2 } from "lucide-react";
import appsScript from "../../../docs/registration/google-apps-script.js?raw";
import emailTemplate from "../../../docs/registration/email-template.html?raw";
import { fetchRegistrationSettings, saveMyRegistrationSettings } from "../lib/api";
import { useAdminT } from "../i18n";
import { registrationSettingsErrors, registrationSettingsQueryKey, valuesFrom, type Values } from "../lib/registrationSettings";

const inputClass =
  "w-full rounded-sm border border-gold/20 bg-secondary/50 px-3 py-2.5 font-body text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none aria-[invalid=true]:border-destructive";

const CopyButton = ({ text, label }: { text: string; label: string }) => {
  const { t } = useAdminT();
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast.success(t("settings.copied"));
        } catch {
          toast.error(t("settings.copyFailed"));
        }
      }}
      className="inline-flex items-center gap-2 rounded-sm border border-gold/40 px-4 py-2 font-body text-sm text-parchment hover:border-gold/70"
    >
      <Copy className="h-4 w-4" aria-hidden="true" />
      {label}
    </button>
  );
};

/** "Contul meu" > registration settings: set once, used by all of this person's events. */
const RegistrationSettingsSection = ({ userId }: { userId: string }) => {
  const { t } = useAdminT();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: registrationSettingsQueryKey(userId),
    queryFn: () => fetchRegistrationSettings(userId),
    refetchOnWindowFocus: false,
  });
  const [values, setValues] = useState<Values>(valuesFrom(null));
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (query.isSuccess) setValues(valuesFrom(query.data));
  }, [query.isSuccess, query.data]);

  const errors = submitted ? registrationSettingsErrors(values) : {};
  const set = (key: keyof Values) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(registrationSettingsErrors(values)).length) return;
    setBusy(true);
    try {
      const clean = (x: string) => x.trim() || null;
      await saveMyRegistrationSettings(userId, {
        sheet_url: clean(values.sheet_url),
        emailjs_service_id: clean(values.service),
        emailjs_template_id: clean(values.template),
        emailjs_public_key: clean(values.key),
      });
      await queryClient.invalidateQueries({ queryKey: registrationSettingsQueryKey(userId) });
      toast.success(t("settings.saved"));
    } catch {
      toast.error(t("settings.saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="registration-settings" className="space-y-4 border-t border-gold/10 pt-6">
      <h2 className="font-display text-xl text-parchment">{t("settings.title")}</h2>
      <p className="font-body text-sm text-muted-foreground">{t("settings.intro")}</p>

      {query.isPending ? (
        <p className="font-body text-sm text-muted-foreground">{t("app.loadingDots")}</p>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="settings-sheet" className="mb-1 block font-body text-sm text-foreground/80">
              {t("settings.sheetUrl")}
            </label>
            <input
              id="settings-sheet"
              type="url"
              inputMode="url"
              placeholder="https://script.google.com/macros/s/.../exec"
              className={inputClass}
              aria-invalid={Boolean(errors.sheet_url)}
              value={values.sheet_url}
              onChange={set("sheet_url")}
            />
            {errors.sheet_url ? (
              <p role="alert" className="mt-1 font-body text-sm text-destructive">
                {t(errors.sheet_url as "errors.sheetUrlFormat")}
              </p>
            ) : (
              <p className="mt-1 font-body text-xs text-muted-foreground">{t("settings.sheetUrlHint")}</p>
            )}
          </div>

          <fieldset className="space-y-3">
            <legend className="mb-1 font-body text-sm text-foreground/80">{t("settings.emailjs")}</legend>
            <p className="font-body text-xs text-muted-foreground">{t("settings.emailjsHint")}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  ["service", "settings.serviceId", "service_..."],
                  ["template", "settings.templateId", "template_..."],
                  ["key", "settings.publicKey", ""],
                ] as const
              ).map(([key, label, placeholder]) => (
                <div key={key}>
                  <label htmlFor={`settings-${key}`} className="mb-1 block font-body text-xs text-foreground/80">
                    {t(label)}
                  </label>
                  <input
                    id={`settings-${key}`}
                    placeholder={placeholder}
                    className={inputClass}
                    aria-invalid={Boolean(errors.emailjs)}
                    value={values[key]}
                    onChange={set(key)}
                    autoComplete="off"
                  />
                </div>
              ))}
            </div>
            {errors.emailjs && (
              <p role="alert" className="font-body text-sm text-destructive">
                {t(errors.emailjs as "errors.emailjsIncomplete")}
              </p>
            )}
          </fieldset>

          <button
            type="submit"
            disabled={busy}
            className="flex items-center gap-2 rounded-sm bg-primary px-5 py-3 font-body text-sm font-medium text-primary-foreground hover:brightness-125 disabled:opacity-50"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {t("settings.save")}
          </button>
        </form>
      )}

      <details className="rounded-sm border border-gold/15 bg-secondary/30 px-4 py-3">
        <summary className="cursor-pointer font-body text-sm text-parchment">{t("settings.guideTitle")}</summary>
        <div className="mt-3 space-y-4 font-body text-sm text-foreground/85">
          <div className="space-y-2">
            <h3 className="font-medium text-parchment">{t("settings.guideSheetTitle")}</h3>
            <ol className="list-decimal space-y-1 pl-5">
              <li>{t("settings.guideSheet1")}</li>
              <li>{t("settings.guideSheet2")}</li>
              <li>{t("settings.guideSheet3")}</li>
              <li>{t("settings.guideSheet4")}</li>
              <li>{t("settings.guideSheet5")}</li>
            </ol>
            <CopyButton text={appsScript} label={t("settings.copyScript")} />
          </div>
          <div className="space-y-2">
            <h3 className="font-medium text-parchment">{t("settings.guideEmailTitle")}</h3>
            <ol className="list-decimal space-y-1 pl-5">
              <li>{t("settings.guideEmail1")}</li>
              <li>{t("settings.guideEmail2")}</li>
              <li>{t("settings.guideEmail3", { to: "{{email}}" })}</li>
              <li>{t("settings.guideEmail4")}</li>
              <li>{t("settings.guideEmail5")}</li>
            </ol>
            <CopyButton text={emailTemplate} label={t("settings.copyTemplate")} />
            <p className="text-xs text-muted-foreground">{t("settings.guideVariables", {
                variables:
                  "{{name}}, {{email}}, {{phone}}, {{package}}, {{price}}, {{event_title}}, {{event_date}}, {{event_location}}, {{event_url}}",
                languageBlock: "{{#is_ro}}…{{/is_ro}}",
              })}</p>
          </div>
        </div>
      </details>
    </section>
  );
};

export default RegistrationSettingsSection;
