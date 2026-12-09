/**
 * Byggsteget för Cloudflare Pages, GitHub Pages och Vercel (2026-10-27, säkerhet B1). Körs i stället för filmsidor.mjs
 * (stegen i .github/workflows/pages.yml och buildCommand i vercel.json).
 *
 * 1. Filmsidorna skrivs ur videor.json (skrivFilmsidor, som förut).
 * 2. Sidans skript flyttas ur index.html till app.<hash>.js, och i dess ställe läggs laddaren ur csp.mjs
 *    i <head>. Laddarens text är alltid densamma, så dess hash står fast i policyn. Skriptfilens namn
 *    byts när koden ändras, så den kan sparas i ett år i elevens webbläsare.
 * 3. Meta-taggens policy byts mot den strikta i csp.mjs.
 * 4. Bygget faller om Content-Security-Policy i verktyg/huvuden.json inte är exakt CSP_HUVUD. Då ligger förra
 *    versionen kvar, och sidan fungerar som förut.
 * 5. Med --vidarekoppla (GitHub Pages och Vercel) blir index.html en sida som skickar vidare till Cloudflare Pages.
 * 6. Med --cloudflare skrivs public/_headers ur verktyg/huvuden.json.
 *
 * Repots public/index.html ändras aldrig av det här: steget vägrar köra utanför Vercel och GitHub
 * Actions, om det inte får en kopia att arbeta i.
 *
 *   node verktyg/publicera.mjs --vidarekoppla   (GitHub Pages-workflowet och Vercel)
 *   node verktyg/publicera.mjs --cloudflare     (Cloudflare Pages)
 *   node verktyg/publicera.mjs --public <mapp>   (en kopia av public/, för prov)
 */
import { readFileSync, writeFileSync, existsSync, readdirSync, rmSync, mkdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { skrivFilmsidor } from "./filmsidor.mjs";
import { CSP, CSP_HUVUD, INLOGG_COOP, INLOGG_CSP, LADDARE, SPEL_CSP, VERKTYG_CSP, VERKTYG_SKRIPT, VERKTYG_STIL, VIDARE, VIDARE_CSP, VIDARE_STIL, VIDARE_TILL } from "./csp.mjs";
import { skrivCloudflareHuvuden } from "./cloudflare.mjs";

const HÄR = dirname(fileURLToPath(import.meta.url));
const i = process.argv.indexOf("--public");
const publicDir = i > 0 ? resolve(process.argv[i + 1]) : join(HÄR, "..", "public");
if (i < 0 && !process.env.VERCEL && !process.env.GITHUB_ACTIONS) {
  console.error("publicera.mjs ändrar public/index.html och körs bara hos Vercel och i GitHub Actions.\nProva lokalt med: node verktyg/publicera.mjs --public <kopia av public>");
  process.exit(1);
}
const fel = (s) => { console.error(`publicera.mjs: ${s}`); process.exit(1); };

// 4. Policyn i huvuden.json måste vara exakt den i csp.mjs. huvuden.json var headers i vercel.json före flytten
// till Cloudflare 2026-11-07, och Vercel har nu bara vidarekopplingens huvuden.
const huvuden = JSON.parse(readFileSync(join(HÄR, "huvuden.json"), "utf8"));
// Spelen under /spel/ har en egen policy (SPEL_CSP), som också måste stämma.
const UNDER = ["/spel/(.*)", "/inlogg/(.*)", "/verktyg/(.*)"];
const varde = (kalla, nyckel) => huvuden.headers.filter((r) => (kalla ? r.source === kalla : !UNDER.includes(r.source))).flatMap((r) => r.headers).filter((h) => h.key === nyckel).map((h) => h.value);
const huvud = varde(null, "Content-Security-Policy"), spelHuvud = varde("/spel/(.*)", "Content-Security-Policy");
// Inloggningen under /inlogg/ har också en egen policy (INLOGG_CSP), den enda som släpper in Googles skript.
const inloggHuvud = varde("/inlogg/(.*)", "Content-Security-Policy"), inloggCoop = varde("/inlogg/(.*)", "Cross-Origin-Opener-Policy");
if (huvud.length !== 1 || huvud[0] !== CSP_HUVUD) fel(`Content-Security-Policy i verktyg/huvuden.json är inte densamma som CSP_HUVUD i verktyg/csp.mjs. Rätt värde:\n${CSP_HUVUD}`);
if (spelHuvud.length !== 1 || spelHuvud[0] !== SPEL_CSP) fel(`Content-Security-Policy för /spel/ i verktyg/huvuden.json är inte densamma som SPEL_CSP i verktyg/csp.mjs. Rätt värde:\n${SPEL_CSP}`);
if (inloggHuvud.length !== 1 || inloggHuvud[0] !== INLOGG_CSP) fel(`Content-Security-Policy för /inlogg/ i verktyg/huvuden.json är inte densamma som INLOGG_CSP i verktyg/csp.mjs. Rätt värde:\n${INLOGG_CSP}`);
if (inloggCoop.length !== 1 || inloggCoop[0] !== INLOGG_COOP) fel(`Cross-Origin-Opener-Policy för /inlogg/ i verktyg/huvuden.json ska vara ${INLOGG_COOP}.`);
// Lärarverktygen under /verktyg/ (2026-12-01) har en egen policy (VERKTYG_CSP) med hashen för varje skript och stil i sidorna.
const verktygHuvud = varde("/verktyg/(.*)", "Content-Security-Policy");
if (verktygHuvud.length !== 1 || verktygHuvud[0] !== VERKTYG_CSP) fel(`Content-Security-Policy för /verktyg/ i verktyg/huvuden.json är inte densamma som VERKTYG_CSP i verktyg/csp.mjs. Rätt värde:\n${VERKTYG_CSP}`);
{
  const dir = join(publicDir, "verktyg");
  for (const f of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".html")) : []) {
    const text = readFileSync(join(dir, f), "utf8").replace(/\r\n?/g, "\n");
    for (const [, tagg, kropp] of text.matchAll(/<(script|style)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
      const hash = `'sha256-${createHash("sha256").update(kropp, "utf8").digest("base64")}'`;
      const lista = tagg.toLowerCase() === "script" ? VERKTYG_SKRIPT : VERKTYG_STIL;
      if (!lista.includes(hash)) fel(`public/verktyg/${f}: ett <${tagg}> saknar sin hash i ${tagg.toLowerCase() === "script" ? "VERKTYG_SKRIPT" : "VERKTYG_STIL"} i verktyg/csp.mjs. Lägg in ${hash} där och det nya värdet av VERKTYG_CSP i verktyg/huvuden.json.`);
    }
    if (/<script\b[^>]*\bsrc=|\sstyle=|\son[a-z]+=/i.test(text)) fel(`public/verktyg/${f}: skript från fil, stilattribut och händelseattribut stoppas av VERKTYG_CSP.`);
  }
}

// 1. Filmsidorna.
skrivFilmsidor(JSON.parse(readFileSync(join(publicDir, "videor.json"), "utf8")).videor, publicDir);

// ?v=<innehållshash> för filerna nedan: md5, 8 tecken, som filhash i bygg.mjs.
const kort = (s) => createHash("md5").update(s).digest("hex").slice(0, 8);

// 1b. Mindre lista först (Rickard 18/11 2026). Det som sägs i filmerna, repliker och undertext, är fem sjättedelar av
// videor.json men behövs först på filmsidan och i sökningen. Det flyttas till text/<id>.json (filmsidan, laddaText i
// index.html) och sok.json (sökningen, laddaAllText), som får ?v=<innehållshash> och sparas i ett år (verktyg/huvuden.json).
// Sökträffarnas miniatyrer (verktyg/smabilder.mjs) läggs i omslagLiten. Repots videor.json ändras aldrig, och står
// texten redan utflyttad (data.sok finns) görs inget.
{
  const fil = join(publicDir, "videor.json");
  const data = JSON.parse(readFileSync(fil, "utf8"));
  if (!data.sok) {
    const textDir = join(publicDir, "text");
    rmSync(textDir, { recursive: true, force: true });
    mkdirSync(textDir);
    const sok = {};
    for (const v of data.videor) {
      if (!/^[a-z0-9-]+$/.test(v.id)) fel(`filmens id ${JSON.stringify(v.id)} går inte att använda som filnamn i text/.`);
      const text = { repliker: v.repliker || [], undertext: v.undertext ?? null };
      const json = JSON.stringify(text);
      writeFileSync(join(textDir, `${v.id}.json`), json, "utf8");
      sok[v.id] = text;
      delete v.repliker; delete v.undertext;
      v.text = `text/${v.id}.json?v=${kort(json)}`;
      const liten = join(publicDir, "omslag", `${v.id}-liten.webp`);
      if (existsSync(liten)) v.omslagLiten = `omslag/${v.id}-liten.webp?v=${kort(readFileSync(liten))}`;
    }
    const sokJson = JSON.stringify(sok);
    writeFileSync(join(publicDir, "sok.json"), sokJson, "utf8");
    data.sok = `sok.json?v=${kort(sokJson)}`;
    const fore = statSync(fil).size;
    writeFileSync(fil, JSON.stringify(data), "utf8");
    console.log(`public/videor.json: texten flyttad till text/ och sok.json (${Math.round(fore / 1024)} kB blev ${Math.round(statSync(fil).size / 1024)} kB), ${data.videor.filter((v) => v.omslagLiten).length} miniatyrer.`);
  }
}

// 1c. Typsnitten sparas (Rickard 18/11 2026): varje url(fonts/….woff2) får ?v=<innehållshash>, och /fonts/* sparas i ett
// år (verktyg/huvuden.json). Utan versionen frågade webbläsaren efter typsnitten vid varje besök.
const medTypsnittsVersion = (text, fran) => text.replace(/url\(((?:\.\.\/)?fonts\/[\w.-]+\.woff2)\)/g, (hela, url) => {
  const f = join(fran, url);
  if (!existsSync(f)) fel(`${url} finns inte (${f}).`);
  return `url(${url}?v=${kort(readFileSync(f))})`;
});
{
  const css = join(publicDir, "inlogg", "inlogg.css");
  if (existsSync(css)) writeFileSync(css, medTypsnittsVersion(readFileSync(css, "utf8"), join(publicDir, "inlogg")), "utf8");
}

// 2 och 3. index.html.
const indexFil = join(publicDir, "index.html");
let html = readFileSync(indexFil, "utf8");
if (html.includes(" data-app=")) fel("index.html är redan byggd (data-app finns). Bygg från repots fil.");
const skript = [...html.matchAll(/<script>\n([\s\S]*?)\n<\/script>\n/g)];
if (skript.length !== 1) fel(`index.html ska ha exakt ett <script> utan attribut, har ${skript.length}.`);
const meta = [...html.matchAll(/<meta http-equiv="Content-Security-Policy" content="[^"]*">/g)];
if (meta.length !== 1) fel(`index.html ska ha exakt en CSP-meta-tagg, har ${meta.length}.`);
if (!html.includes("</head>")) fel("index.html saknar </head>.");
// Trusted Types (säkerhet B2): en vanlig sträng i innerHTML ger TypeError i elevens webbläsare, och då går
// den delen av sidan sönder. Bygget faller hellre, så att förra versionen ligger kvar.
const forsta = html.slice(0, skript[0].index).split("\n").length + 1;
const osakra = [...skript[0][1].matchAll(/\.innerHTML\s*=(?!=)(?!\s*html\()|insertAdjacentHTML|\.outerHTML\s*=(?!=)|document\.write|\.srcdoc\s*=(?!=)/g)]
  .map((m) => `rad ${forsta + skript[0][1].slice(0, m.index).split("\n").length - 1}: ${m[0]}`);
if (osakra.length) fel(`index.html lägger in HTML utan html() (Trusted Types). Skriv el.innerHTML = html(…) eller el.replaceChildren():\n${osakra.join("\n")}`);
// Stilattribut (säkerhet B4): policyn har style-src-attr 'none', så style="…" gör ingenting hos eleven.
const stilFel = [...html.matchAll(/\sstyle\s*=|setAttribute\(\s*["']style["']|\.style\.cssText\s*=(?!=)/g)]
  .map((m) => `rad ${html.slice(0, m.index).split("\n").length}: ${m[0].trim()}`);
if (stilFel.length) fel(`index.html har stilattribut, som policyn stoppar (style-src-attr 'none'). Skriv data-stil="egenskap:värde" och lägg egenskapen i STILAR, eller använd el.style.setProperty:\n${stilFel.join("\n")}`);

// Laddaren lägger in skriptet asynkront, så det kan komma innan sidan är färdigläst. Koden väntar
// därför på DOMContentLoaded, som skriptet sist i body gjorde av sig självt.
const app = `(function(){var k=function(){\n${skript[0][1]}\n};if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",k,{once:true});else k()})();\n`;
const namn = `app.${createHash("sha256").update(app, "utf8").digest("hex").slice(0, 16)}.js`;
for (const f of readdirSync(publicDir)) if (/^app\.[0-9a-f]{16}\.js$/.test(f) && f !== namn) rmSync(join(publicDir, f));
writeFileSync(join(publicDir, namn), app, "utf8");

html = html.replace(skript[0][0], () => "");
html = medTypsnittsVersion(html, publicDir);
html = html.replace(meta[0][0], () => `<meta http-equiv="Content-Security-Policy" content="${CSP}">`);
html = html.replace("</head>", () => `<script data-app="${namn}">${LADDARE}</script>\n</head>`);
writeFileSync(indexFil, html, "utf8");
if (!existsSync(join(publicDir, namn))) fel(`${namn} skrevs inte.`);
console.log(`public/index.html: skriptet flyttat till ${namn} (${Math.round(app.length / 1024)} kB), policyn strikt.`);

// 5. GitHub Pages (säkerhet 3a, 2026-10-27) och Vercel (flytten 2026-11-07): --vidarekoppla byter index.html mot en sida som skickar
// eleven vidare till samma ställe hos Cloudflare, med adressens # och det eleven sparat på Pages (VIDARE i
// csp.mjs). Allt ovan körs ändå, så att Pages blir en full kopia igen om flaggan tas bort i pages.yml.
if (process.argv.includes("--cloudflare")) skrivCloudflareHuvuden(huvuden, publicDir);
if (process.argv.includes("--vidarekoppla")) {
  writeFileSync(indexFil, `<!doctype html>
<html lang="sv">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${VIDARE_CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Winterhälls matematikvideor</title>
<link rel="canonical" href="${VIDARE_TILL}/">
<script>${VIDARE}</script>
<noscript><meta http-equiv="refresh" content="0; url=${VIDARE_TILL}/"></noscript>
<style>${VIDARE_STIL}</style>
</head>
<body>
<p>Videoteket finns på <a href="${VIDARE_TILL}/">${VIDARE_TILL.replace("https://", "")}</a>.</p>
</body>
</html>
`, "utf8");
  console.log(`public/index.html: vidarekoppling till ${VIDARE_TILL}.`);
}
