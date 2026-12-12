# Videoteket

Statisk webbsida där eleverna hittar alla matematikvideor och kan söka i det som sägs, med hopp
direkt till sekunden i filmen. Ingen server, ingen inloggning. Publiceras på Cloudflare Pages.

- `register.json` — en post per video: titel, `ar` (året berättelsen utspelar sig; tidslinjen
  sorteras kronologiskt efter det), kurs, moment, begrepp, beskrivning, sökväg till projektet, `youtube` (video-id, tomt tills filmen är uppladdad), `omslag`. Valfritt `fil`
  (direktlänk till mp4 i full kvalitet — spelas då i stället för YouTube). Lägg också in
  `youtube` när det finns: spärrar skolans nät GitHub byter spelaren till YouTube själv.
  Filmer som hör till en serie och inte är historiska berättelser får `"serie": "formelbladet"`
  (och gärna `"del": N`). De står inte på tidslinjen utan under fliken Formelbladet på filmvalet
  (`#formelbladet`), i delordning; filmsidan visar "Del N av 5", siffrorna 1–5 och nästa del.
  Glöms fältet känns serien igen på id:t (`formelbladet-N-…`), och delen på siffran i id:t.
  Hyllorna på filmvalet: Matematik 1c (alla filmer utan `serie`, i årsordning), Matematik 2a
  (`"serie": "ma2a"`, `#ma2a`), Matematik 2c (`"serie": "ma2c"`, `#ma2c`) och Formelbladet. Ma 2a- och
  Ma 2c-filmerna är berättelser som Ma 1c-filmerna och står i årsordning; en flik syns när hyllan har
  en film. Malthus och maten flyttades 2026-10-26 från Ma 1c till Ma 2c (exponentialekvation) med
  id:t kvar, så den posten har `"serie": "ma2c"` och `"del": 1` utskrivna.
  Formelbladsdelarnas kort visar den del av formelbladet som filmen går igenom (utklipp tejpade på
  papper, som i videorna): `node verktyg/formelblad-kort.mjs` skriver `assets/kort/<id>.png`, och
  bygg.mjs använder den före omslaget till kortet, sökträffarna, Nästa del och affischen.
  Före och sen (Rickards val 2026-11-27): berättelsefilmerna har `kortnamn` (knappens namn, som
  «pq-formeln») och `bygger` (0–2 id för filmerna den bygger på). Filmsidan visar en rad mellan rubriken
  och spelaren: «Före» är `bygger`, och «Sen» är filmerna vars `bygger` pekar på den här. Formelbladets
  delar har ingen rad, eftersom de har Nästa del. Bygget stoppar för ett `bygger` som inte finns och för
  en film i en kedja utan `kortnamn`. Rickard har läst listan, så en ny film får sin rad i samma steg
  som Din tur-posten. `ritaKedja()` i `index.html`.
- `kapitel.json` — kapitlen per film, `[fras, rubrik]`, skrivna för hand. Frasen är de första orden
  där kapitlet börjar (minst fem, så att den bara finns på ett ställe); `node bygg.mjs` slår upp
  sekunden i rösten, så kapitlen flyttar med när rösten görs om.
- `dintur.json` — uppgiften "Din tur" som varje film slutar med. Per film: `fraga`, `delar`
  (en eller flera frågor med `typ` `tal`, `ekvation`, `uttryck`, `olikhet`, `intervall`, `ord`,
  `faktorer` eller `losningar`,
  `svar`, `fel` med vanliga fel och förklaringen till dem, `tangenter` för telefonens knappar;
  `ord` jämför ett ord, t.ex. ett prefix, med en lista av godkända stavningar, och en ensam bokstav
  jämförs exakt så att M och m är olika; `faktorer` vill ha ett tal som produkt av primtal,
  t.ex. 899 = 31 · 29, där `svar` är talet; `losningar` vill ha alla lösningar i valfri ordning,
  t.ex. "5 och 7" eller "x₁ = 7, x₂ = 5", där `svar` är en lista),
  `ledtrad` (`fras` = var i filmen metoden visas, slås upp som kapitlen; valfritt `till` = frasen där snutten
  slutar, se nedan) och `losning` (stegen). Sidan rättar i webbläsaren: uttryck
  jämförs genom att räknas ut i några punkter, så 5ab(3b + 2a) räknas som rätt. `utanfor` kräver
  att så mycket som möjligt är utbrutet, `prova` visar elevens formel för n = 1, 2, 3 …
  `figur` (Rickard 2026-09-29: bildstöd, framför allt i geometrin) är en plåt som i videorna med
  strecken, talen och vinklarna ritade ovanpå i kod, i rutans koordinater 1920 × 1080: `bild` (plåtens
  namn: ur filmens `assets/platar/`, eller ur `assets/dintur/` för plåtar målade bara till Din tur —
  prompterna i `bildprompter.md`), `tema` (`scen` vitt bläck på målningar, `papper` svart på
  pappersuppslag), valfritt `blak` (eget bläck), `utsnitt` (en del av plåten) och `delar` (linje, pil,
  vinkel, ratvinkel, sida, text …, se `figur()` i `index.html`). Bara det som står i uppgiften ritas,
  och det som efterfrågas i accentfärgen. Bygget bakar plåten till `public/dintur/<id>.jpg`.
  Prova en figur på sin plåt: `node verktyg/figurprov.mjs <id>` (skärmbild med Chrome utan fönster).
  Snutten (Rickards val 2026-11-27): «Se det i filmen» spelar en liten spelare i rutan, från ledtrådens
  sekund till nästa kapitelgräns och högst två minuter, och stannar själv med fokus i fältet. Början och
  slutet läggs vid meningsgränser i textningen. Är kapitlet för långt eller för kort, sätter `till` slutet
  (frasen är de första orden i den första meningen som inte ska spelas). `snuttFor()` i `index.html`.
  Provpasset (Rickards val 2026-11-27): «Starta provpasset» under Inför provet ger sex Din tur-frågor ur
  provets filmer, en i taget, och sedan «Det här kan du» och snuttarna till resten. Hänvisar frågan bakåt
  i filmen («ett annat skepp», «I samma arv»), står frågan som den ska läsas utan filmen i `passFraga`, och
  delfrågorna vid behov i `passDelar`. Urvalet är `passUrval()` i `index.html`, och framstegen står i
  `framsteg[id].pass` och `framsteg.provpass`.
  Notisen om Din tur (när eleven pausar) visas från slutet av kapitlet där ledtråden ligger;
  `notisFran` (fras eller sekund) sätter gränsen för hand. Bygget skriver ut gränsen för varje film
  och varnar om den faller tillbaka på Din tur-kapitlet eller 70 %.
  Slutrutan (frågan över filmens sista bild) krymper texten tills «Svara på frågan» står ovanför
  kontrollraden (`passaSlut()`, 2026-12-12). Spärren `node verktyg/dintur-rull.mjs` spelar varje film
  till slutet, klickar som en elev på dator, bärbar och mobil och fäller om knappen är täckt eller om
  frågan inte står i fönstret efteråt. Kör den efter ändringar i spelaren, slutrutan eller Din tur.
- `node bygg.mjs` — bygger `public/videor.json` ur projektens `assets/tal-tider.json` (replikerna
  med uppmätta tider) och kopierar omslagen till `public/omslag/` (720 px jpeg; finns
  `omslag-utan-titel.png` bredvid omslaget blir den `<id>-ren.jpg` och används på sidan, eftersom
  titeln står i text). Startsidans scen (9/12) görs av `verktyg/introfilm.py` ur `assets/intro-film/`
  (plåten ur ChatGPT och klippen ur Gemini och Flow, prompterna i `prompter.md`): `public/omslag/intro.jpg`,
  `intro-loop.mp4` och `intro-film-mask.webp`. Sidan visar målningen i 2 s och spelar sedan loopen, där figurerna
  rör sig hela tiden, bara i rutan där de står. Bygget rör inte de filerna, utom deras `?v=`.
  Varje bild får `?v=<innehållshash>` i `videor.json` och i `index.html` (Vercel cachar
  `/omslag/*` ett dygn — utan version syntes inte ett nytt omslag). Bygget kör också
  `verktyg/hitta-valj.py`, som mäter upp masken `public/omslag/valj-glimt.png`:
  stjärnor, stadens ljus och floden. Målningen ritas i WebGL2 och shadern
  ändrar dess egna pixlar: stjärnor och ljus glimrar, vattnet rör sig. Utan
  WebGL2 visas bilden stilla. Skriptet behöver numpy, scipy och Pillow; sätt `VIDEOTEK_PYTHON`
  eller lägg en venv i `verktyg/.venv`. Utan python behålls de gamla maskerna. Sist skriver
  `verktyg/filmsidor.mjs` en sida per film i `public/film/<id>/` med filmens titel och bild, så att
  en länk i Classroom får förhandsvisning. Sidan skickar vidare till `#<id>&t=<sekund>`.
- Vid publiceringen kör Cloudflare- och Pages-jobben `node verktyg/publicera.mjs`: filmsidorna skrivs, sidans
  skript flyttas ur `index.html` till `app.<hash>.js` och policyn blir strikt (se `SAKERHET.md`).
  Live-sidans `index.html` skiljer sig därför från repots. Jämför med
  `node verktyg/publicera.mjs --public <kopia av public>`, aldrig med repots fil.
- `public/` — det som publiceras: `index.html` + data. Formen följer `DESIGNBRIEF.md` (efter
  stgeorgescrypt.org.uk/then-and-now): intro i helskärm → vågrät tidslinje "Välj en film" (hjulet
  rullar i sidled; lodrät lista under 700 px) → filmens sida med spelare och kapitel. Sök via
  förstoringsglaset (eller tangenten `/`). Sökningen har kursknappar (Alla kurser, Ma 1c, Ma 2a, Ma 2c; kursen
  eleven kom från är vald; Ma 2c är filmerna med Matematik 2c som kurs eller i `kurser`) och rättar stavfel mot orden i filmerna ("pytagoras" söks som Pythagoras,
  med "Sök ändå på …" bredvid). Adresser: `#filmer` (Ma 1c), `#ma2a`, `#ma2c`, `#formelbladet` (serien), `#provet`, `#<id>`, `#<id>&t=<sekund>`, och
  `film/<id>/?t=<sekund>` för länkar som delas. Typsnitten ligger i `public/fonts/` (Jost,
  Cormorant Garamond, Kalam, Playpen Sans), aldrig Google Fonts; en accentfärg (`--accent`).
- Sökningen (Rickard 2026-10-05: "den absolut mest relevanta filmen") rangordnar efter filmens
  ÄMNE: momentet väger mest, sedan titeln, de första begreppen och kapitelrubrikerna, och sist hur
  ofta ordet sägs (med avtagande vikt). En rubrik som handlar om bara det man söker väger mer än en
  som nämner det; ovanliga ord väger mer än vanliga; ett ord i ett annat ord (sinus i cosinus) räknas
  mindre än ordet självt; vinkel, vinkeln och vinklar har samma stam. Huvudordet (ett namn som bara
  finns i en film, annars det första ämnesordet) ska höra till filmens ämne. Prov:
  `node verktyg/soktest.mjs` (130 elevfrågor med facit, varav 40 kontrollfrågor) och
  `node verktyg/soktest.mjs "fråga"` för poängen. Kör provet efter ändringar i sökningen eller nya
  filmer, och lägg till frågor för nya filmer.
- Framsteg sparas i elevens webbläsare (`localStorage`, nyckeln `framsteg`): var eleven slutade,
  om filmen är sedd och om Din tur är löst. Korten i filmvalet visar det, och filmen fortsätter där
  eleven slutade.
- Filmen spelas från egen fil (`fil` i registret): en 1080p-mp4 som ligger som GitHub-release i
  det här repot (`gh release create <tag> <mp4> <alla andra filer>` i ett enda anrop, adress
  `https://github.com/rw222ix-eng/matematikvideor/releases/download/<tag>/<fil>`; stöder
  delvisa hämtningar så hopp i filmen fungerar). Releaserna är oföränderliga (2026-10-27): en publicerad
  release kan inte få fler filer eller bytta filer (`gh release upload` och `--clobber` nekas), och
  taggen kan aldrig användas igen, inte ens om releasen raderas. En fil som ska bytas får en ny tagg
  (`<id>-v8`). `gh release verify <tag>` visar att filerna är de som publicerades. Kodning ur 4K-exporten:
  `ffmpeg -i <2160p.mp4> -vf scale=1920:1080 -c:v libx264 -preset medium -crf 20 -c:a aac -b:a 192k -movflags +faststart <1080p.mp4>`
  (filerna är 50–75 MB). Utan `fil` används YouTube (`youtube`-id) i stället.
- Efter en publicering städar `verktyg/stada-publicering.mjs` på datorn, startad av push-hooken `vt-push`: filmens
  `utgar-*`, mellansteg i `assets/export` som går att bygga om, äldre `cache/release-v*` och klonen, när publiceringen är
  kontrollerad och inget annat arbetar med filmen. Slutfilen, den publicerade filens kopia, `-svans*` och cacherna som
  kostat krediter rörs inte. `torr <id>` visar vad som skulle tas bort, och loggen ligger i
  `E:/Matematikvideos/_stadning/stadning.log`.
- Spelaren är sidans egen: `<video>` med egna kontroller; med YouTube körs inbäddningen med `controls=0` och styrs via IFrame API
  i en ram från `https://matematikvideor-inbaddat.pages.dev` (`inbaddat/public/yt.html`, sedan 2026-10-27; GeoGebra i Din tur
  ligger i `ggb.html` där). Sidan pratar med ramen med postMessage, se `SAKERHET.md`
  (spela/pausa, tidslinje, hastighet, kopiera länk hit, ljud, helskärm, tangenterna mellanslag/k,
  ←/→ 5 s, j/l 10 s, < och > hastighet, f, c, m). Tangenterna gäller när spelaren har fokus eller
  inget annat har det, så mellanslag på en knapp trycker på knappen.
  Undertexterna ritas av sidan ur projektets `assets/tal.srt` (fältet `undertext` i videor.json,
  Charter som i filmen); YouTubes egna textremsor stängs av. Valet textning på/av sparas i webbläsaren.

Publicera: **https://winterhalls-matte.pages.dev** (Cloudflare Pages sedan 2026-11-07, projektet `winterhalls-matte`).
Jobbet `cloudflare` i `.github/workflows/pages.yml` laddar upp `public/` och inbäddningen (`inbaddat/public/` till
https://matematikvideor-inbaddat.pages.dev) vid varje push till `main`, klart på ~1 min. Cloudflares Git-koppling används
inte, eftersom gratisplanen har 500 byggen i månaden. Samma workflow publicerar reserven
**https://rw222ix-eng.github.io/matematikvideor/** (GitHub Pages), vars startsida skickar vidare till samma ställe hos
Cloudflare med elevens sparade framsteg (`--vidarekoppla`, se SAKERHET.md). Ta bort flaggan i `pages.yml` så blir
GitHub Pages en full kopia igen. Den gamla adressen winterhalls-matte.vercel.app (länken i Classroom sedan 2026-09-06)
skickar vidare till Cloudflare när flytten är kontrollerad. Alltså: ändra register.json → `node bygg.mjs` → commit →
`git push`.

Ny video: lägg en post i `register.json` (youtube-id från den olistade uppladdningen), kör
`node bygg.mjs`, commit, push. Stoppar bygget på en fras (finns inte, eller finns flera gånger)
har manuset ändrats: skriv om frasen i `kapitel.json` eller `dintur.json`.

Kvalitet: exportera i högsta bitrate ur Diffusion Studio; ladda upp till YouTube som 2160p
(uppskalad 1080-master) så hamnar filmen i YouTubes högsta kvalitetsskikt. Vill man ha originalfilen
utan omkodning: lägg mp4:n hos Cloudflare R2 (fri utgående trafik) och sätt `fil` i registret.

Newton, tipsfiguren (2026-09-25): sex bilder i `assets/figur/` (prata, blink, pekar, glad, fundersam,
förvånad), målade i ChatGPT-projektet som riktade ändringar av samma bild. `node verktyg/newton-blink.mjs`
målar blinkbilden ur prata (ChatGPT vred huvudet när ögonen stängdes). `node verktyg/newton.mjs 376
assets/figur/newton-*.png` friställer dem med gemensam ram till `public/figur/*.webp` (kräver cwebp).
Tipsen och när de visas står i `TIPS` och `Newton` i index.html.
