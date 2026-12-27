# Formularul de înregistrare al site-ului

Pagina `/events/<adresa-evenimentului>/register` (și `/en/...`, `/hu/...` etc.) este un singur
formular pentru toate evenimentele. Setările sunt în două locuri:

- **O singură dată, pentru fiecare persoană:** în admin → **Contul meu → Setări înregistrare**:
  - **Link Google Sheet** (obligatoriu): adresa scriptului Google care scrie înregistrările în Sheet (vezi mai jos).
  - **EmailJS** (opțional): Service ID, Template ID și Public Key ale contului EmailJS al persoanei.
    Toate trei sau niciunul; fără ele nu se trimite niciun email.
  - Pagina are și un ghid, cu butoane care copiază scriptul și șablonul de email.
- **La fiecare eveniment:** secțiunea **Înregistrare → Formularul site-ului**, unde completezi doar
  **pachetele**: numele (în engleză) și prețul, exact cum apar pe pagină, de exemplu `300 lei` sau `60 €`.
  Ordinea din admin este ordinea de pe pagină.

### Prețuri early bird

La fiecare pachet, pe lângă prețul standard, poți bifa:

- **Super early bird:** un preț pentru primele N înscrieri la acel pachet (N îl alegi tu, la fiecare pachet).
- **Early bird:** un preț valabil până la o dată, inclusiv ziua respectivă (ora României).

Ordinea e mereu: super early bird cât mai sunt locuri, apoi early bird până la dată, apoi standard.
Pagina arată prețul valabil în acel moment și câte locuri mai sunt la super early bird. Când cineva
trimite formularul, baza de date verifică din nou prețul: dacă între timp s-a ocupat ultimul loc sau a
trecut data, participantul vede noul preț și trebuie să apese din nou „Trimite” ca să-l confirme.
Doi oameni nu pot lua simultan același ultim loc.

Locurile ocupate se numără în Supabase (tabelul `registration_claims`, fără nume sau emailuri). În admin,
la pachet, vezi „Ocupate până acum”. O înscriere numărată rămâne numărată: dacă cineva renunță, rezolvi
manual. Dacă schimbi numărul de locuri, se aplică imediat.

La un eveniment se folosesc mereu setările celui care a creat evenimentul, chiar dacă îl editează
altcineva. Dacă își schimbă setările, schimbarea se aplică la toate evenimentele lui. Un eveniment cu
formularul site-ului nu poate fi publicat cât timp creatorul lui nu are linkul Google Sheet (ca ciornă se poate salva).

Butonul „Înregistrare” de pe pagina evenimentului duce la acest formular și dispare după ce
evenimentul s-a terminat. Textele paginii sunt în cele 5 limbi, în `src/locales/<limbă>/common.json`
(cheile `registration.*`).

## 1. Google Sheet (o singură dată)

1. Creează un Google Sheet nou, de exemplu „Înregistrări Tango Oradea”.
2. În Sheet: **Extensions → Apps Script**. Șterge ce e acolo și lipește conținutul fișierului
   [`google-apps-script.js`](./google-apps-script.js). Salvează.
3. **Deploy → New deployment**, tipul **Web app**:
   - *Execute as:* **Me**
   - *Who has access:* **Anyone**
4. Acceptă permisiunile cerute de Google și copiază adresa **Web app URL** (se termină cu `/exec`).
5. Lipește adresa în admin, în **Contul meu → Setări înregistrare → Link Google Sheet**.

Fiecare eveniment primește automat propria foaie (tab), cu numele adresei evenimentului, la prima
înregistrare. Aceeași adresă de script poate fi folosită la toate evenimentele.

### De ce nu se amestecă datele între evenimente

Scriptul recunoaște evenimentul după ID-ul lui din baza de date (`event_id`), care nu se schimbă niciodată:

- **Evenimente în aceeași perioadă** (de exemplu un curs de 3 luni și un weekend intensiv): fiecare scrie în tabul lui.
- **Două evenimente cu același titlu:** au ID-uri diferite, deci taburi diferite. Dacă numele tabului există deja, noul tab primește „(2)”.
- **Adresa evenimentului se schimbă după ce au început înregistrările:** înregistrările noi merg tot în tabul de la început.
- **Redenumești un tab de mână:** scriptul îl găsește în continuare.
- **Înregistrări trimise în același timp:** scriptul le scrie pe rând, una câte una.
- **Mai mulți administratori:** fiecare poate folosi același Sheet (fiecare eveniment are tabul lui, dar toți cei cu acces la Sheet văd toate taburile) sau își poate face propriul Sheet cu propria copie a scriptului și pune adresa lui în „Contul meu”.

Poți muta sau șterge de mână coloane din tab. Coloanele care nu mai sunt trimise (de exemplu `event_date` sau `language` dintr-o versiune mai veche a scriptului) rămân goale la înregistrările noi și pot fi șterse.

Atenție: dacă ștergi un tab, următoarea înregistrare a acelui eveniment creează un tab nou.

Dacă modifici scriptul mai târziu: **Deploy → Manage deployments → Edit → Version: New version**,
altfel Google rulează în continuare varianta veche. Adresa rămâne aceeași.

## 2. Emailul de confirmare (EmailJS)

Emailul către participant este trimis din contul EmailJS al celui care a creat evenimentul, cu
valorile din **Contul meu → Setări înregistrare**. Fiecare își face contul lui (gratuit, 200 de
emailuri pe lună) și își scrie textul în EmailJS, la șablon. În câmpul **To Email** al șablonului
pune `{{email}}`. Șablonul în 5 limbi este și în fișierul [`email-template.html`](./email-template.html).

Variabilele trimise de site, pe care le poți folosi în subiect și în text:

| Variabilă | Ce conține | Exemplu |
| --- | --- | --- |
| `{{name}}` | numele participantului | Ana Pop |
| `{{email}}` | emailul participantului | ana@example.com |
| `{{phone}}` | telefonul (poate fi gol) | 0740 123 456 |
| `{{package}}` | pachetul ales | Full pass |
| `{{price}}` | prețul plătit, cum e scris în admin (cel valabil în momentul înscrierii) | 100 € |
| `{{price_tier}}` | treapta de preț: Super early bird, Early bird sau Standard | Early bird |
| `{{private_lesson}}` | „Da” / „Nu” dacă evenimentul are bifa de oră privată, altfel gol | Da |
| `{{event_title}}` | titlul evenimentului, în română | Weekend cu Carolina Jador |
| `{{event_date}}` | data (și ora), în română | sâmbătă, 7 noiembrie 2026, 20:00–23:30 (o zi) sau 7–8 noiembrie 2026 (mai multe zile) |
| `{{event_location}}` | locul evenimentului | Feeling Dance Studio, Oradea |
| `{{event_url}}` | linkul paginii evenimentului | https://oradeatango.ro/events/weekend-cu-carolina |
| `{{event}}` | adresa scurtă a evenimentului | weekend-cu-carolina |
| `{{event_id}}` | ID-ul evenimentului din baza de date (folosit de Sheet) | 8f1c2d3e-... |
| `{{language}}` | limba în care s-a completat formularul | ro, en, hu, es sau sk |
| `{{submitted_at}}` | momentul înregistrării (UTC) | 2026-10-01T08:00:00.000Z |
| `{{#is_ro}}` ... `{{/is_ro}}` | textul dintre ele apare doar dacă formularul a fost completat în română; la fel `is_en`, `is_hu`, `is_es`, `is_sk` | vezi mai jos |

### Un singur șablon pentru toate limbile

Participantul primește doar blocul limbii în care a completat formularul. Emailurile EmailJS sunt
HTML, deci rândurile noi se fac cu `<p>` (paragraf) și `<br>` (rând nou); altfel tot textul apare pe
un singur rând. În EmailJS, la conținutul șablonului, deschide editorul de cod (butonul `<>` /
„Source code”), lipește textul de mai jos și apoi schimbă textele dintre etichete cum vrei:

```html
{{#is_ro}}
<p>Bună {{name}},</p>
<p>Mulțumim pentru înregistrarea la <strong>{{event_title}}</strong><br>
{{event_date}}, {{event_location}}</p>
<p>Pachet ales: <strong>{{package}}</strong> – {{price}} ({{price_tier}})</p>
<p>În curând vei primi un alt email cu variantele de plată și toate detaliile.</p>
<p>Detalii: <a href="{{event_url}}">{{event_url}}</a></p>
<p>Te așteptăm cu drag,<br>Tango Oradea</p>
{{/is_ro}}
{{#is_en}}
<p>Hi {{name}},</p>
<p>Thank you for registering for <strong>{{event_title}}</strong><br>
{{event_date}}, {{event_location}}</p>
<p>Your package: <strong>{{package}}</strong> – {{price}} ({{price_tier}})</p>
<p>You will soon receive another email with the payment options and all the details.</p>
<p>Details: <a href="{{event_url}}">{{event_url}}</a></p>
<p>We look forward to welcoming you,<br>Tango Oradea</p>
{{/is_en}}
{{#is_hu}}
<p>Kedves {{name}}!</p>
<p>Köszönjük, hogy regisztráltál a(z) <strong>{{event_title}}</strong> eseményre<br>
{{event_date}}, {{event_location}}</p>
<p>Választott csomag: <strong>{{package}}</strong> – {{price}} ({{price_tier}})</p>
<p>Hamarosan küldünk egy újabb e-mailt a fizetési lehetőségekkel és a részletekkel.</p>
<p>Részletek: <a href="{{event_url}}">{{event_url}}</a></p>
<p>Szeretettel várunk!<br>Tango Oradea</p>
{{/is_hu}}
{{#is_es}}
<p>Hola {{name}}:</p>
<p>Gracias por inscribirte en <strong>{{event_title}}</strong><br>
{{event_date}}, {{event_location}}</p>
<p>Tu paquete: <strong>{{package}}</strong> – {{price}} ({{price_tier}})</p>
<p>En breve recibirás otro correo con las opciones de pago y todos los detalles.</p>
<p>Detalles: <a href="{{event_url}}">{{event_url}}</a></p>
<p>¡Te esperamos con mucho cariño!<br>Tango Oradea</p>
{{/is_es}}
{{#is_sk}}
<p>Ahoj {{name}},</p>
<p>ďakujeme za registráciu na <strong>{{event_title}}</strong><br>
{{event_date}}, {{event_location}}</p>
<p>Vybraný balík: <strong>{{package}}</strong> – {{price}} ({{price_tier}})</p>
<p>Čoskoro ti pošleme ďalší e-mail s možnosťami platby a všetkými podrobnosťami.</p>
<p>Podrobnosti: <a href="{{event_url}}">{{event_url}}</a></p>
<p>Tešíme sa na teba,<br>Tango Oradea</p>
{{/is_sk}}
```

Și subiectul poate fi pe limbi, de exemplu:
`{{#is_ro}}Înregistrare confirmată{{/is_ro}}{{#is_en}}Registration confirmed{{/is_en}}{{#is_hu}}Regisztráció visszaigazolva{{/is_hu}}{{#is_es}}Inscripción confirmada{{/is_es}}{{#is_sk}}Registrácia potvrdená{{/is_sk}}`

Titlul, data și locul evenimentului rămân în română în toate limbile.

În Google Sheet ajung doar datele participantului: `submitted_at`, `name`, `email`, `phone`, `package`, `price`, `price_tier` și `private_lesson` (Da / Nu, gol dacă evenimentul nu are bifa de oră privată). Evenimentul îl știi după tab. Restul variabilelor sunt doar pentru email.

## Ordinea la trimitere

1. Înregistrarea se scrie în Google Sheet (ce contează cel mai mult).
2. Apoi se trimite emailul de confirmare.

Fără EmailJS setat, participantul vede doar „Am primit înregistrarea ta. Organizatorul te va contacta
cu detaliile.”, fără nicio mențiune despre email.

Dacă emailul nu pleacă (de exemplu s-a terminat cota lunară EmailJS de 200 de emailuri), participantul
vede „Am primit înregistrarea, dar emailul de confirmare nu a putut fi trimis” și datele sunt totuși
în Sheet.
