# Så är videoteket skyddat

Skriven 2026-10-27. Ändra filen när ett skydd eller en extern källa ändras. Hur man anmäler ett fel står i `SECURITY.md`. Siffrorna inom parentes är kraven i OWASP ASVS 5.0.

## Sidan

- Statisk sida. Cloudflare Pages och GitHub Pages bygger med `node verktyg/publicera.mjs` i `.github/workflows/pages.yml`, och Vercel med `--vidarekoppla` (`vercel.json`). Steget skriver filmsidorna, flyttar sidans skript ur `index.html` till `app.<hash>.js` och byter policyn mot den strikta i `verktyg/csp.mjs`. Bygget använder bara Node, inga npm-paket.
- GitHub Pages (sedan 2026-10-27) och Vercel (sedan flytten 2026-11-07) skickar vidare till Cloudflare Pages, eftersom Pages inte kan skicka säkerhetshuvudena nedan och Vercels gratisplan inte gäller arbete i tjänsten. Båda kör `publicera.mjs --vidarekoppla`, som byter startsidan mot en sida som skickar eleven till samma ställe hos Cloudflare: `#<film>&t=…` följer med, och filmsidorna på Pages går via startsidan dit. Det eleven sparat på Pages-adressen (localStorage, se nästa punkt) följer med i `#flytt=…`, eftersom webbläsaren håller de två adressernas lagring isär. Sidan hos Cloudflare tar bara emot det när eleven kommer från Pages eller Vercel (`document.referrer`), skriver en inställning bara om den saknas och slår ihop framstegen, och tar sedan bort `#flytt=…` ur adressen. Tas flaggan bort i `pages.yml` blir Pages en full kopia av videoteket igen, till exempel om Cloudflare ligger nere. Hos Vercel skickar `vercel.json` allt utom startsidan och filmsidorna vidare med 308.
- Ingen besöksmätning. Filmerna kräver ingen inloggning och sätter inga kakor. Spelen har en frivillig inloggning med skolans Google-konto, med en kaka från spelservern (se «Inloggningen till spelen» nedan).
- Sidan sparar i elevens webbläsare (localStorage): `fart`, `formelbladKurs`, `framsteg`, `hjalpVisad`, `provKlass`, `textning`, `tips`, `tipsSedda` och `volym`. Inget av det är känsligt, och inget av det skickas härifrån (14.3.3). I sessionStorage ligger `spelInlogg`, spelserverns senaste svar `{ inloggad, klass }`, bara för att raden under fliken Spel ska ritas direkt. Det avgör ingenting: servern läser kakan.
- Klasslänken med klassens nyckel (`?klass=TE26A&k=…`, `spelKlass`, 2026-11-09) är borta sedan 2026-11-14. En gammal länk fungerar som en vanlig länk: startsidan tar bort `klass` och `k` ur adressen med `history.replaceState` och raderar en sparad `spelKlass`.
- Text från `videor.json` går genom `esc()` innan den läggs in som HTML (1.2.1). Sidan använder inte `eval` (1.3.2).
- Trusted Types (B2, 2026-10-27): webbläsaren tar bara emot HTML och skriptadresser som gått genom sidans egna policyer, `videotek` (funktionen `html()` i `index.html`) och `laddare` (laddaren i `verktyg/csp.mjs`). `html()` stoppar HTML med skript, ramar, stilmallar, händelseattribut och `javascript:`, också i webbläsare utan Trusted Types. Ingen annan policy får skapas, och det finns ingen default-policy. Chrome och Edge sedan 2020, Safari 26 och Firefox 148 har stödet.

## Skydden i webbläsaren (3.1.1, 3.7.5)

Huvudena står i `verktyg/huvuden.json` (förut i `vercel.json`) och skrivs till `public/_headers` för Cloudflare. GitHub Pages kan inte skicka egna huvuden, så där gäller bara det som går i meta-taggarna. Kolumnen Pages gäller när Pages är en full kopia (utan `--vidarekoppla`). Vidarekopplingen har en egen policy (`VIDARE_CSP` i `verktyg/csp.mjs`) med bara sitt skript och sin stil.

| Skydd | Vad det stoppar | Vercel | Pages |
| --- | --- | --- | --- |
| Content-Security-Policy | skript som inte är sidans egna (hash och `'strict-dynamic'`: bara laddaren och filmsidornas vidarekoppling får köra, och de skript de själva lägger in), bilder, ramar och anrop från andra värdar än de i tabellen nedan, en injicerad `<base>`, formulär som skickas bort, plugins | huvud | meta-tagg |
| `frame-ancestors 'none'` och X-Frame-Options: DENY | att en annan sida lägger videoteket i en ram (klickkapning) | huvud | saknas |
| Strict-Transport-Security, 2 år, preload | att sidan öppnas utan https | huvud, och hela `.app` ligger i webbläsarnas preload-lista | 1 år, satt av GitHub |
| X-Content-Type-Options: nosniff | att en fil tolkas som något annat än den är | huvud | saknas |
| Referrer-Policy | att hela adressen skickas till andra värdar | huvud | meta-tagg |
| Permissions-Policy | kamera, mikrofon, plats, sensorer, betalning och 19 funktioner till. Helskärm, autoplay och krypterad film gäller bara sidan och inbäddningsadressen | huvud | saknas |
| Cross-Origin-Opener-Policy: same-origin | att en sida som öppnat videoteket kommer åt fönstret | huvud | saknas |
| Cross-Origin-Resource-Policy | att andra sidor läser in sidans filer i elevens webbläsare. Omslagen under `/omslag/` är undantagna, så att Classroom kan visa förhandsbilden | huvud | saknas |
| X-Robots-Tag: noindex, nofollow | att sökmotorer listar filerna (sidan är olistad) | huvud, och meta-tagg i HTML | meta-tagg |

En äldre webbläsare som inte känner ett skydd hoppar över det. Sidan fungerar då som vanligt, men utan just det skyddet. CSP nivå 2, som policyn bygger på, finns i alla stora webbläsare sedan 2017.

Policyn står i `verktyg/csp.mjs` (`CSP` för meta-taggarna, `CSP_HUVUD` för huvudet) och i `verktyg/huvuden.json`. Bygget faller om de två skiljer sig, och då ligger förra versionen kvar. `node verktyg/csp.mjs` skriver ut raden till `verktyg/huvuden.json`. Meta-taggen i repots `public/index.html` är mildare och gäller bara när `public/` provas lokalt med skriptet inline. Byggsteget byter den.

`public/index.html` ska ha exakt ett `<script>` utan attribut. Bygget faller om det har fler. Händelseattribut (`onclick="…"`) och `javascript:`-länkar körs inte under den strikta policyn. Sätt lyssnare i skriptet i stället.

HTML läggs bara in med `el.innerHTML = html(…)`. En vanlig sträng i `innerHTML`, `insertAdjacentHTML`, `outerHTML` eller `srcdoc` ger `TypeError` i webbläsare med Trusted Types. Töm ett element med `el.replaceChildren()`.

Stilattribut gör ingenting (B4, 2026-10-27, `style-src-attr 'none'`), så ett injicerat stilattribut kan inte flytta, täcka eller dölja något. Stilblocken i `<head>` står kvar. Sidans egna värden skrivs som `data-stil="egenskap:värde;…"` och sätts med `style.setProperty`, som policyn släpper igenom. Bara egenskaperna i `STILAR` i `index.html` sätts, och bara värden av rätt form. En bild får bara komma från sidans egna filer. En ny egenskap läggs till i `STILAR` med en regel för värdet. `el.style.setProperty(…)` och `el.style.x = …` fungerar som vanligt. Bygget faller om `index.html` har ett stilattribut, `setAttribute("style", …)` eller `style.cssText = …`.

## Spelen under /spel/ (2026-11-09)

- Rickard valde 2026-11-09 att spelen ska ligga «Inne i videoteket». De byggs och provas i geogebra-guidens repo (privat). `verktyg/spel.mjs` hämtar filerna i `spel-filer.json` från geogebra-guiden.pages.dev till `public/spel/` vid publiceringen hos Cloudflare och kontrollerar varje sha256. En fil som inte stämmer stoppar publiceringen.
- `/spel/*` har en egen policy, `SPEL_CSP` i `verktyg/csp.mjs`: allt från sidans egen adress (skript, worker, ljud, bilder, anslutningar), inget från andra värdar, inga ramar. Spelen kör three.js, en worker och stilar från skript, och de klarar inte sidans Trusted Types och `style-src-attr 'none'`. `'wasm-unsafe-eval'` släpper in WebAssembly men inte eval: Trons KTX2-bilder packas upp med Basis transkodare, som är en WebAssembly-modul från sidans egen adress. `cloudflare.mjs` tar bort sidans policy för `/spel/*` med en !-rad, och bygget faller om policyn i `huvuden.json` inte är `SPEL_CSP`.
- `/spel/rum`, `/spel/topplista`, `/spel/halsa`, `/spel/inlogg` och de andra vägarna i `RUTTER` (`verktyg/cloudflare.mjs`) går genom `functions/spel/` till spelservern (Workern spel-server, service bindingen SPEL i `wrangler.toml`). `public/_routes.json` gör att inga andra adresser kör funktionerna.
- Spelservern tar bara emot anslutningar från videotekets adress. Den sparar elevens spelnamn (eget, utan filter, Rickards val) och poängen på veckans topplista, för inloggade elever under kontots kod. Inga IP-adresser. Gäster skrivs inte på någon lista.
- `verktyg/spelprov.mjs` provar policyn, funktionerna och Tron lokalt i wrangler pages dev.

## Inloggningen till spelen (2026-11-14)

Rickard valde 2026-11-14 att eleven loggar in med skolans Google-konto i stället för klasslänkens nyckel, som var en delad hemlighet per klass. Förbundets it har godkänt det (hans besked samma dag).

- Googles skript (Google Identity Services) laddas bara på `/inlogg/`, en egen sida med en egen policy, `INLOGG_CSP` i `verktyg/csp.mjs`. Startsidans policy och spelens `SPEL_CSP` släpper inte in Google. `cloudflare.mjs` tar bort sidans policy och `Cross-Origin-Opener-Policy` för `/inlogg/*` med !-rader, och bygget faller om värdena i `huvuden.json` inte är `INLOGG_CSP` och `INLOGG_COOP`.
- `/inlogg/*` har `Cross-Origin-Opener-Policy: same-origin-allow-popups`, eftersom Googles inloggningsfönster svarar med postMessage. Resten av sidan har kvar `same-origin`.
- Policyn för `/inlogg/*` har `'unsafe-inline'` för stilar, eftersom Googles skript sätter stilar på knappens behållare. Skript tillåts bara från sidans egen adress och `https://accounts.google.com/gsi/client`.
- Sidan får ett id-token av Google och skickar det till `/spel/inlogg` på sin egen adress. Spelservern kontrollerar signaturen, mottagaren (appens klient-id), utfärdaren, giltighetstiden, skolans domän (fältet `hd`) och en nonce som är bunden till webbläsaren med en kaka. Sidan sparar varken token, adress eller namn.
- Servern svarar med en kaka som skript inte kan läsa (HttpOnly, Secure, SameSite=Strict, `__Host-`), giltig terminen ut. Den bär två koder för kontot, ingen adress och ingen klass. Klassen slås upp ur lärarens klasslista vid varje anslutning. Listan ligger på servern som kod och klass, utan adresser.
- Vägen tillbaka efter inloggningen (`?till=`) tar bara emot en väg på sidans egen adress. Allt annat blir `/#spel`.
- Appen ber bara om det som krävs för inloggning (namn, adress, profilbild) och får ingen åtkomst till elevens Drive, mejl eller Classroom.
- Texten på `/inlogg/` och `/inlogg/personuppgifter.html` säger vad som sparas och hur länge. Ändras det, ändra texten.
- `verktyg/spelflikprov.mjs` provar policyn för `/inlogg/`, raden under fliken Spel och, med spelserverns provkonton lokalt, en hel inloggning.

## Externa värdar (13.1.1)

| Värd | Varför | Direktiv |
| --- | --- | --- |
| matematikvideor-inbaddat.pages.dev | GeoGebra och YouTube-reserven, i ramar (se nedan) | frame-src |
| github.com, release-assets.githubusercontent.com, objects.githubusercontent.com | filmerna, som ligger under Releases i det här repot | media-src |
| sidans egen adress ('self') | startsidans klipp `omslag/intro-k*.mp4` (9/12) | media-src |
| accounts.google.com/gsi/ | Googles inloggningsknapp, bara på `/inlogg/*` (se ovan) | script-src, style-src, connect-src, frame-src i `INLOGG_CSP` |

### GeoGebra och YouTube på en egen adress (B3, 2026-10-27)

GeoGebras och YouTubes kod körs inte på videotekets sida. De ligger i ramar från Vercel-projektet `matematikvideor-inbaddat` (mappen `inbaddat/`, sidorna `ggb.html` och `yt.html`). Blir GeoGebra eller YouTube kapade, når deras kod bara sin egen ram, inte elevens framsteg eller resten av sidan.

- Sidan och ramen pratar med postMessage. Båda kontrollerar avsändarens ursprung och fönster (ASVS 3.5.5). Ramen tar bara emot kommandon till spelaren (spela, pausa, spola, ljud, fart), och sidan tar bara emot läget och «klar», «start» eller «fel».
- Ramarna går bara att bädda in från videoteket (`frame-ancestors`). En ram vars `o=` inte är videoteket kör ingenting.
- Policyn för ramarna står i `inbaddat/huvuden.mjs`: www.geogebra.org i ggb.html, www.youtube.com i yt.html. Publiceringen faller om `inbaddat/huvuden.json` inte stämmer med sidorna.
- Helskärm, autoplay och krypterad film delegeras till ramens adress i Permissions-Policy, och ramen delegerar dem vidare till YouTube.

Typsnitten ligger i `public/fonts/`. Google Fonts används inte, så att Google inte ser elevernas adresser.

## Tredjepartsdelar (15.1.2)

| Del | Version | Licens | Hur den uppdateras |
| --- | --- | --- | --- |
| GeoGebra (`deployggb.js` och grafräknaren) | den GeoGebra serverar just då | GeoGebras villkor | av GeoGebra, utan att repot ändras |
| YouTube IFrame API | den YouTube serverar just då | YouTubes villkor | av YouTube, utan att repot ändras |
| Cormorant Garamond, Jost, Kalam, Noto Sans, Noto Serif (bara σ), Noto Sans Math (bara ⇔), Playpen Sans | fasta filer i `public/fonts/` | SIL Open Font License 1.1 (`OFL-*.txt`) | bara med en commit |
| actions/checkout, cache, configure-pages, upload-pages-artifact, deploy-pages | låsta på SHA i workflowen | MIT | Dependabot varje vecka (`.github/dependabot.yml`) |
| wrangler med beroenden, för utläggningen till Cloudflare | låsta med kontrollsumma i `utlaggning/package-lock.json` | MIT, Apache-2.0 med flera (står i lockfilen) | Dependabot varje månad. Körs bara i workflowen och når aldrig eleven |

### Varför GeoGebra och YouTube saknar SRI (3.6.1)

Subresource Integrity kräver att filen är byte för byte densamma vid varje besök. `deployggb.js` och `iframe_api` ändras av GeoGebra och YouTube utan förvarning, och de laddar i sin tur fler skript. En hash skulle spärra Din tur och reserven nästa gång de ändras. I stället får de bara komma från sina egna värdar över https, och de körs på en egen adress, så att deras kod inte når resten av sidan.

## Spelen som app (2026-11-15)

- Rickard valde 2026-11-15 «Webben, med Installera-knapp». `public/manifest.webmanifest` gör videoteket installerbart som en app som börjar på fliken Spel, och knappen under fliken visas där webbläsaren erbjuder installation (`beforeinstallprompt`). Laddaren i `verktyg/csp.mjs` tar emot händelsen, eftersom den kan komma innan skriptet laddats.
- Policyn har `worker-src 'self'` och `manifest-src 'self'` (förut `'none'`). Inget från andra värdar.
- `public/sw.js` svarar på sidbyten med nätets svar (navigation preload). Bara utan nät svarar den med en egen kort sida. `sw.js`, manifestet och `spel-app.json` har `Cache-Control: no-cache`, och registreringen har `updateViaCache: 'none'`.
- Spelens filer i appen (Rickard 2026-11-15 «Spara filerna i appen»): i den installerade appen sparar `sw.js` spelens bilder, ljud och skript under /spel/ i Cache Storage, en post per fils sha256. Den lämnar bara ut en fil som står i fillistan `public/spel-app.json` (skrivs av `verktyg/spel.mjs` ur `spel-filer.json`), och sparar bara det vars innehåll stämmer med listans sha256 och storlek. Listan hämtas på nytt vid varje start, så en ny utläggning syns vid nästa start. En fil från en annan version eller en avbruten nedladdning lämnas aldrig ut i stället för rätt fil. Det gamla tas bort när den nya versionens ändrade filer är hämtade. Rader med `reserv: true` i `spel-filer.json` (Trons webp-bilder bredvid de packade .ktx2) står inte i listan, så appen sparar dem aldrig och sidan hämtar dem från nätet när den behöver dem.
- Bara appen: appen startar på `/?app=1#spel`, och sidan håller kvar `?app=1` när den visas fristående. En vanlig flik går aldrig genom det sparade. Inloggningen (`/inlogg/`), spelserverns vägar, filmerna (mp4 och allt med Range), arbetstrådar och allt utanför /spel/ går förbi.
- Inget sparas om `navigator.storage.estimate()` visar att mindre än 128 MB skulle stå ledigt, eller om webbläsaren säger att det är fullt. Då går spelet som i en flik.
- Registreringen går genom Trusted Types-policyn `videotek`, vars `createScriptURL` bara släpper igenom `/sw.js`.
- Ta bort service workern: se checklistan nedan. En `sw.js` som saknas (404) tar inte bort en som redan är installerad.

### Utläggningens checklista för appen

1. `public/spel-app.json` finns i bygget (`spel.mjs` skriver den) och har samma antal filer som `spel-filer.json`.
2. `/sw.js`, `/manifest.webmanifest` och `/spel-app.json` svarar med `Cache-Control: no-cache` på den utlagda sidan.
3. Måste service workern bort hos alla elever: kopiera `verktyg/sw-bort.js` till `public/sw.js`, ta bort `navigator.serviceWorker.register` i blocket «Installera spelen» i `public/index.html` och lägg ut. Den tar bort allt sparat och avregistrerar sig vid elevens nästa besök. Ta inte bort `sw.js` (404 tar inte bort en installerad worker).
4. Ändras sättet filerna sparas på: byt namnen `spel-filer-1` och `spel-lage-1` i `sw.js`. Det gamla tas då bort när den nya workern startar.

## Tidsgränser för larm (15.1.1)

| Larm | Åtgärdas inom |
| --- | --- |
| hemlighetsskanningen hittar en nyckel | samma dag: nyckeln byts, sedan rensas den |
| Dependabot eller CodeQL, kritisk eller hög | 7 dagar |
| Dependabot eller CodeQL, medel eller låg | 30 dagar, eller avfärdas med en motivering |
| anmälan via `SECURITY.md` | svar inom en vecka, rättelse som i `SECURITY.md` |

`public/.well-known/security.txt` (RFC 9116) visar vart fel anmäls. Workflowet `security-txt.yml` faller en gång i månaden när det är under 60 dagar kvar till `Expires`, och då mejlar GitHub.

Workflowet `nattlig.yml` (C1, 2026-10-27) kör `kontroll/nattlig.mjs` varje natt. Det bygger HEAD som Vercel och Pages gör och jämför varje fil och varje huvud i `verktyg/huvuden.json` och `inbaddat/huvuden.json` med det som serveras. Det provar också sidan i Chrome: startsidan, sökningen, en film, Din tur med GeoGebra, formelbladet, Newton och YouTube-reserven, utan CSP-brott i någon ram, och att Trusted Types nekar injicerad HTML. Sist kontrollerar det att Pages skickar vidare. Det som faller provas igen efter 4 minuter. Faller det igen mejlar GitHub. En fil som skiljer betyder att någon ändrat sidan utanför repot eller att en publicering inte gått igenom. Kontrollen stoppar aldrig en publicering. Den använder bara `playwright-core`, med version och kontrollsumma låsta i `kontroll/package-lock.json`, och Chrome som finns på GitHubs maskiner. Lokalt: `cd kontroll && npm ci --ignore-scripts && node nattlig.mjs`.

## Repot

- Rulesetet «Skydda main» nekar force-push och radering av main. «Skydda taggarna» nekar radering och flytt av alla taggar, så de 381 äldre releaserna ligger kvar på samma commit.
- Releaserna är oföränderliga sedan 2026-10-27. En publicerad film kan inte bytas ut under samma adress, och varje release får en attestering (`gh release verify <tagg>`). Alla filer läggs upp i samma `gh release create <tagg> <filer>`.
- Workflowen måste vara låsta på SHA (`sha_pinning_required`). Det gäller också åtgärder som en åtgärd anropar inuti.
- Pages-bygget får härkomst (`actions/attest-build-provenance`). `gh attestation verify <fil> -R rw222ix-eng/matematikvideor` visar vilken commit en fil från Vercel eller Pages kommer från.

## Innan du ändrar sidan

- En ny extern källa (bild, typsnitt, ram eller film från en annan värd) spärras tills den står i `verktyg/csp.mjs`, `verktyg/huvuden.json` och meta-taggen i `public/index.html`. Ett skript från en annan värd hör inte hemma på sidan. Lägg det i en egen sida under `inbaddat/public/`, med policyn i `inbaddat/huvuden.mjs`, och bädda in den som GeoGebra och YouTube. Lägg också in den i tabellen över externa värdar med skälet. Öppna sidan och läs konsolen efter CSP-fel innan du pushar.
- Lägg aldrig tillbaka Google Fonts eller besöksmätning (Rickards beslut 2026-10-25).
- Workflowen använder bara `actions/*` och `github/*`, låsta på SHA. En åtgärd från någon annan läggs inte in.
- Inga hemligheter i repot. `.gitignore` spärrar `.env*`, `*.pem` och `*.key`.
