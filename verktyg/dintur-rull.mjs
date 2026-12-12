// Spärren mot «Svara på frågan» som inte når frågan (Rickard 2026-12-12, Sagrada Família: «då scrollas man inte
// ner hela vägen till frågan»). Orsaken var slutrutan: tre långa frågor gjorde texten högre än bilden, knappen
// hamnade under kontrollraden och klicket gick till den i stället. Provet spelar varje film med Din tur till slutet
// och klickar på knappen som en elev, utan force: en knapp som något annat täcker fäller provet. Sedan ska frågan
// och första svarsfältet stå helt inne i fönstret (fältet när det ryms där tillsammans med frågan). Det provas på dator (1920×1080), bärbar (1366×768) och mobil
// (390×844 och liggande 844×390, tryck), med ett vanligt klick, ett snabbt dubbelklick, ett klick i samma stund som slutrutan kommer
// medan filmen spelar, och notisen «Din tur» när filmen pausas. Slutkod 1 vid fel, också vid JavaScript-fel.
//
//   node verktyg/dintur-rull.mjs                                         sidan i public/, med en egen server
//   BAS=https://winterhalls-matte.pages.dev node verktyg/dintur-rull.mjs   den utlagda sidan
//   ID=ba1a-06-areaskala,kepler-och-planeterna node verktyg/dintur-rull.mjs  bara de filmerna
//   LAGE=barbar node verktyg/dintur-rull.mjs                             bara ett läge (dator, barbar, mobil, liggande)
//   SATT=klick node verktyg/dintur-rull.mjs                              bara ett sätt (klick, dubbelklick, medan-den-spelar, notisen)
//   BILDER=<mapp> node verktyg/dintur-rull.mjs                           skärmbild efter varje klick
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(process.env.E2E || "file:///E:/Transkribera/e2e/");
const { chromium } = require("playwright");

const PUB = process.env.VAKT_PUBLIC || join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "public");
let BAS = (process.env.BAS || "").replace(/\/$/, ""), server = null;
if (!BAS) {
  const TYP = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".vtt": "text/vtt", ".srt": "text/plain" };
  server = createServer(async (q, s) => {
    let p = decodeURIComponent(new URL(q.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
    try { const b = await readFile(join(PUB, p)); s.writeHead(200, { "content-type": TYP[extname(p)] || "application/octet-stream" }); s.end(b); }
    catch { s.writeHead(404); s.end(); }
  }).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  BAS = `http://127.0.0.1:${server.address().port}`;
}
const svar = await fetch(`${BAS}/videor.json`);
if (!svar.ok) { console.error(`videor.json: ${svar.status} på ${BAS}`); process.exit(1); }
const valda = process.env.ID ? process.env.ID.split(",") : null;
const filmer = (await svar.json()).videor.filter((v) => v.dinTur && (!valda || valda.includes(v.id)));
if (!filmer.length) { console.error("Inga filmer med Din tur att prova."); process.exit(1); }
const LAGEN = [
  { namn: "dator", viewport: { width: 1920, height: 1080 } },
  { namn: "barbar", viewport: { width: 1366, height: 768 } },
  { namn: "mobil", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { namn: "liggande", viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
].filter((l) => !process.env.LAGE || process.env.LAGE.split(",").includes(l.namn));
const SATT = ["klick", "dubbelklick", "medan-den-spelar", "notisen"].filter((x) => !process.env.SATT || process.env.SATT.split(",").includes(x));
const BILDER = process.env.BILDER || "";

const webb = await chromium.launch({ channel: "chrome", headless: !process.env.VISA });
const fel = [];
let antal = 0;
for (const l of LAGEN) {
  const ctx = await webb.newContext({ viewport: l.viewport, isMobile: !!l.isMobile, hasTouch: !!l.hasTouch, deviceScaleFactor: l.deviceScaleFactor || 1 });
  // Tipsen av och inget sparat framsteg: varje film börjar från början.
  await ctx.addInitScript(() => { try { localStorage.setItem("tips", "av"); localStorage.removeItem("framsteg"); } catch { } });
  for (const v of filmer) for (const satt of SATT) {
    const vem = `${l.namn} ${v.id} ${satt}`;
    const p = await ctx.newPage();
    const jsFel = []; p.on("pageerror", (e) => jsFel.push(String(e)));
    antal++;
    try {
      await p.goto(`${BAS}/#${v.id}`, { waitUntil: "domcontentloaded" });
      await p.waitForFunction((titel) => document.title.startsWith(`${titel} · `) && !document.getElementById("dintur").hidden, v.titel, { timeout: 30000 });
      await p.waitForFunction(() => { const x = document.querySelector("#duk video"); return x && x.readyState >= 1 && x.duration > 0; }, null, { timeout: 30000 });
      const tryck = async (sel, ggr = 1) => {
        // Utan force: täcker något knappen, faller klicket efter 4 s med «intercepts pointer events».
        for (let i = 0; i < ggr; i++) { if (l.hasTouch) await p.tap(sel, { timeout: 4000 }); else await p.click(sel, { timeout: 4000 }); }
      };
      if (satt === "notisen") {
        // Pausad efter notisgränsen: notisen «Din tur» kommer efter en halv sekund.
        await p.evaluate(() => { const x = document.querySelector("#duk video"); x.muted = true; x.currentTime = x.duration - 3; x.pause(); });
        await p.waitForFunction(() => { const n = document.getElementById("duk-dintur"); return n && !n.hidden && n.getBoundingClientRect().width > 0; }, null, { timeout: 15000 });
        await tryck("#duk-dintur");
      } else {
        await p.evaluate((nara) => { const x = document.querySelector("#duk video"); x.muted = true; x.currentTime = x.duration - (nara ? 1.2 : 0.4); return x.play().catch(() => {}); }, satt === "medan-den-spelar");
        await p.waitForFunction(() => { const s = document.getElementById("duk-slut"); return s && !s.hidden; }, null, { timeout: 30000, polling: 16 });
        if (satt !== "medan-den-spelar") await p.waitForTimeout(700);   // slutrutan tonas in på 0,6 s
        await tryck("#duk-svara", satt === "dubbelklick" ? 2 : 1);
      }
      // Glidningen tar högst 1,1 s.
      await p.waitForTimeout(1600);
      const m = await p.evaluate(() => {
        const r = (el) => { const b = el.getBoundingClientRect(); return { topp: Math.round(b.top), botten: Math.round(b.bottom) }; };
        const f = document.getElementById("dintur-fraga");
        const inp = [...document.querySelectorAll("#dintur-delar input")].find((x) => x.getBoundingClientRect().height > 0);
        return { h: innerHeight, fraga: r(f), falt: inp ? r(inp) : null, rullat: Math.round(scrollY) };
      });
      const inne = (x) => x && x.topp >= 0 && x.botten <= m.h;
      if (!inne(m.fraga)) fel.push(`${vem}: frågan står ${m.fraga.topp}–${m.fraga.botten} px i ett fönster på ${m.h} px`);
      // Svarsfältet krävs bara när det ryms i fönstret under den klistrade toppraden (110 px) tillsammans med frågan.
      // I en liggande mobil (390 px) står Din tur-bilden mellan dem, och då räcker frågan överst.
      else if (m.falt && m.falt.botten - m.fraga.topp <= m.h - 150 && !inne(m.falt)) fel.push(`${vem}: svarsfältet står ${m.falt.topp}–${m.falt.botten} px i ett fönster på ${m.h} px`);
      if (jsFel.length) fel.push(`${vem}: JavaScript-fel: ${jsFel.join(" | ")}`);
      console.log(`${fel.length && fel[fel.length - 1].startsWith(vem) ? "FEL" : "ok "} ${vem} (frågan ${m.fraga.topp}–${m.fraga.botten}, fönstret ${m.h})`);
      if (BILDER) await p.screenshot({ path: `${BILDER}/${l.namn}-${v.id}-${satt}.png` });
    } catch (e) {
      fel.push(`${vem}: ${e.message.split("\n").filter((x) => /intercepts|Timeout|Error/.test(x)).slice(0, 2).join(" ").replace(/\x1b\[[0-9;]*m/g, "")}`);
      console.log(`FEL ${vem}`);
    }
    await p.close();
  }
  await ctx.close();
}
await webb.close(); if (server) server.close();
console.log(`${filmer.length} filmer, ${antal} klick mot ${BAS}.`);
console.log(`Fel: ${fel.length}`); fel.forEach((x) => console.log(`  ${x}`));
process.exit(fel.length ? 1 : 0);
