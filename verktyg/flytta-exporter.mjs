/**
 * Städar <mapp>/assets/export för utlagda filmer. Filmbyggena lägger cirka 100 GB per dygn där, och E: blev full igen
 * två dagar efter varje rensning.
 *
 * I en byggmapp till en film som ligger i public/videor.json på main:
 *   - utgar-*.mp4 (slutfilmer som en nyare export bytt ut) FLYTTAS till D: (Rickard 2026-12-12 på kortet om E-disken:
 *     «Flytta efter utläggning»)
 *   - mellanstegen <mapp>-1080p.mp4 (råexporten), -varvD, -varvD-filmiskt, -ingang, -ingang-ljud och -klipp TAS BORT
 *     (Rickard 2026-12-22 på kortet om E-disken: «Ja, bygg den»). De går att bygga om: nästa bygge gör då hela steget.
 * Bara när filen är äldre än ett dygn och äldre än releasen som ligger ute, så att det som byggs för nästa version
 * står kvar. Aldrig något utanför assets/export (release-mappar, röst- och
 * Topaz-cache ligger i cache/), aldrig en mapp som ett jobb i Big Brain Clubs kö, en process, .las/appen eller en
 * ändring de senaste 15 minuterna rör, och aldrig en fil som en process har öppen: filen byter först namn till
 * .flyttas-<namn> i samma mapp, och det nekar Windows då.
 *
 * Byggmapparna: mappen i register.json och varje mapp direkt under E:/Matematikvideos vars cache/release* har en
 * mp4 med releasens storlek (bygget lägger releasen i en arbetskopia som viete-nyrost).
 *
 * Kopian hamnar i D:/Fran-E-<datum>/Matematikvideos/<mapp>/assets/export/<namn>, som 12/12. Originalet tas bort först
 * när kopian har samma storlek och samma ändringstid (högst 3 s skillnad, D: är exFAT). Varje flyttad fil står i
 * _stadning/flyttat.tsv med den exakta ändringstiden, så att `tillbaka` kan lägga den på plats igen precis som den var.
 * Delbygget (_bygg/delbygge.py) känner igen förra montaget på storlek och ändringstid i nanosekunder.
 *
 * Kopior som legat på D: i 30 dagar räknat från flytten tas bort i samma körning (Rickard 2026-12-12: «Radera efter
 * 30 dagar»), men bara filer som har en flyttrad i manifestet, ligger i D:/Fran-E-<datum>/Matematikvideos/ och har
 * manifestets storlek. Inget annat på D: rörs. Den borttagna filen får en rad «raderad» i manifestet och i stadning.log.
 *
 * Push-hooken (stada-publicering.mjs anmal) kör `kor --om-dags` efter varje push från en vt-klon, högst en gång per
 * sex timmar. Den kopierar också sig själv till _stadning/flytta-exporter.mjs, som _bygg/bygg-varvD.sh anropar med
 * `tillbaka` innan delbygget läser förra bygget.
 *
 *   node verktyg/flytta-exporter.mjs torr                                   visar vad som skulle ske, ändrar inget
 *   node verktyg/flytta-exporter.mjs kor [--om-dags]                         flyttar och tar bort
 *   node verktyg/flytta-exporter.mjs tillbaka <mapp> [<filnamn> ...]         lägger tillbaka (förval: varvD och varvD-filmiskt)
 *   node verktyg/flytta-exporter.mjs --prov                                 ska sluta med «alla fall rätt»
 *
 * Loggar: _stadning/flytt/<tid>.log per körning, en rad i _stadning/stadning.log och ett avsnitt i minnet
 * logg-filmer-och-klipp.md när något flyttats. Bara Node och Python (för den exakta ändringstiden), inga npm-paket.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const VERSION = 3;

const ROT = "E:/Matematikvideos";
const MAL = "D:/";
const REPO = "rw222ix-eng/matematikvideor";
const MINNE = "C:/Users/bolun/.claude/projects/E--Transkribera/memory/logg-filmer-och-klipp.md";
const MINUT = 60_000;
const TIMME = 60 * MINUT;
const DYGN = 24 * TIMME;
const STILLA = 15 * MINUT;
const MELLAN = 6 * TIMME;
const GIB = 1024 ** 3;
const MARGINAL_D = 50 * GIB;
const SPARA_D = 30 * DYGN;
const TOLERANS_MS = 3000;
const SORTER = ["varvD", "varvD-filmiskt", "ingang", "ingang-ljud", "klipp"];

const lst = (p) => { try { return fs.lstatSync(p); } catch { return null; } };
const enDir = (p) => { const s = lst(p); return !!s && s.isDirectory() && !s.isSymbolicLink(); };
const normal = (s) => String(s ?? "").replace(/\\/g, "/").toLowerCase();
const gb = (b) => `${(b / GIB).toFixed(1).replace(".", ",")} GB`;
const snedstreck = (p) => String(p).replace(/\\/g, "/");
const datum = (ms) => new Date(ms).toLocaleDateString("sv-SE");

// Vad filen är, eller null när den aldrig rörs. N är byggmappens namn. utgar flyttas, resten tas bort.
export function sort(namn, N) {
  if (namn === `${N}-1080p.mp4`) return "raexport";
  if (/^utgar-.+\.mp4$/i.test(namn)) return "utgar";
  for (const s of SORTER) if (namn === `${N}-1080p-${s}.mp4`) return s;
  return null;
}

// ─── Byggmapparna ─────────────────────────────────────────────────────────────────────────────────────────

function rorsInte(m) {
  try { return fs.readFileSync(path.join(m.mapp, "rors-inte.txt"), "utf8").split(/\r?\n/).map((s) => normal(s.trim()).replace(/\/+$/, "")).filter(Boolean); }
  catch { return []; }
}
const skyddad = (p, lista) => lista.some((s) => normal(p) === s || normal(p).startsWith(`${s}/`) || s.startsWith(`${normal(p)}/`));

// Mapparna direkt under roten som har assets/export, med storlekarna på mp4-filerna i deras cache/release*.
function allaMappar(m) {
  const ut = [];
  for (const n of fs.readdirSync(m.rot)) {
    if (/^(vt-|_|\.)/.test(n)) continue;
    const p = path.join(m.rot, n);
    if (!enDir(p) || !enDir(path.join(p, "assets", "export"))) continue;
    const storlekar = new Set();
    const cache = path.join(p, "cache");
    if (enDir(cache)) {
      for (const r of fs.readdirSync(cache)) {
        if (!/^release/i.test(r) || !enDir(path.join(cache, r))) continue;
        for (const f of fs.readdirSync(path.join(cache, r))) {
          const s = /\.mp4$/i.test(f) ? lst(path.join(cache, r, f)) : null;
          if (s?.isFile()) storlekar.add(s.size);
        }
      }
    }
    ut.push({ namn: n, p, storlekar });
  }
  return ut;
}

// Varje byggmapp hör till högst en utlagd film. Svar: [{ namn, p, film }].
export function byggMappar(filmer, m) {
  const ut = [];
  for (const d of allaMappar(m)) {
    const film = filmer.find((f) => normal(f.projekt) === normal(d.namn)) ?? filmer.find((f) => f.storlek > 0 && d.storlekar.has(f.storlek));
    if (film) ut.push({ namn: d.namn, p: d.p, film });
  }
  return ut;
}

// Arbetar något med mappen? Svar: skälet, eller null. Går det inte att veta, räknas det som att det gör det.
function aktiv(d, m, processer) {
  const ord = normal(d.namn);
  let jobb;
  try { jobb = m.jobb(); } catch (e) { return `jobbkön gick inte att läsa: ${e.message}`; }
  for (const j of jobb) {
    if (j.status !== "ko" && j.status !== "kor") continue;
    if (normal(`${j.mapp} ${j.kommando} ${j.logg} ${JSON.stringify(j.miljo ?? "")}`).includes(ord)) return `jobbet «${j.titel}» i kön rör mappen`;
  }
  const appen = path.join(m.rot, ".las", "appen");
  if (enDir(appen)) {
    for (const n of fs.readdirSync(appen)) {
      let text = n;
      try { text += fs.readFileSync(path.join(appen, n), "utf8"); } catch { /* låset släpptes */ }
      if (normal(text).includes(ord)) return ".las/appen är taget för mappen";
    }
  }
  if (processer.fel) return `processlistan gick inte att läsa: ${processer.fel}`;
  const hit = processer.rader.find((r) => normal(r).includes(ord));
  if (hit) return `en process rör mappen: ${hit.slice(0, 160)}`;
  // Ändringar de senaste 15 minuterna: filerna i assets/export och mapparna i cache två nivåer ner.
  const gans = m.nu() - STILLA;
  const exp = path.join(d.p, "assets", "export");
  for (const n of fs.readdirSync(exp)) if ((lst(path.join(exp, n))?.mtimeMs ?? 0) >= gans) return `${n} har ändrats de senaste 15 minuterna`;
  const titta = (p, djup) => {
    const s = lst(p);
    if (!s || !s.isDirectory() || s.isSymbolicLink()) return false;
    if (s.mtimeMs >= gans) return true;
    if (!djup) return false;
    for (const n of fs.readdirSync(p)) if (titta(path.join(p, n), djup - 1)) return true;
    return false;
  };
  if (titta(path.join(d.p, "cache"), 2)) return "cache har ändrats de senaste 15 minuterna";
  return null;
}

// Filerna som ska flyttas ur en byggmapp: äldre än ett dygn och äldre än den utlagda releasen.
export function kandidater(d, m) {
  const gans = Math.min(m.nu() - DYGN, d.film.publicerad);
  const exp = path.join(d.p, "assets", "export");
  const ut = [];
  for (const n of fs.readdirSync(exp).sort()) {
    const s = sort(n, d.namn);
    if (!s) continue;
    const st = lst(path.join(exp, n));
    if (!st?.isFile() || st.mtimeMs >= gans) continue;
    ut.push({ namn: n, sort: s, src: path.join(exp, n), byte: st.size });
  }
  return ut;
}

// ─── Plan, flytt och återställning ────────────────────────────────────────────────────────────────────────

export function malVag(m, mapp, namn) {
  return path.join(m.mal, `Fran-E-${datum(m.nu())}`, "Matematikvideos", mapp, "assets", "export", namn);
}

const manifestFil = (m) => path.join(m.mapp, "flyttat.tsv");

export async function planera(m) {
  const filmer = await m.filmer();
  const processer = (() => { try { return { rader: m.processer() }; } catch (e) { return { rader: [], fel: e.message }; } })();
  const skydd = rorsInte(m);
  const plan = { filer: [], kvar: [] };
  for (const d of byggMappar(filmer, m)) {
    const filer = kandidater(d, m);
    if (!filer.length) continue;
    if (skyddad(d.p, skydd)) { plan.kvar.push(`${d.namn}: står i rors-inte.txt`); continue; }
    const a = aktiv(d, m, processer);
    if (a) { plan.kvar.push(`${d.namn} (${filer.length} filer, ${gb(filer.reduce((s, f) => s + f.byte, 0))}) står kvar: ${a}`); continue; }
    for (const f of filer) plan.filer.push({ ...f, mapp: d.namn, film: d.film.id, dst: f.sort === "utgar" ? malVag(m, d.namn, f.namn) : null });
  }
  return plan;
}

// En fil som en avbruten körning lämnade som .flyttas-<namn> får sitt namn tillbaka.
function aterstall(m, logg) {
  for (const d of allaMappar(m)) {
    const exp = path.join(d.p, "assets", "export");
    for (const n of fs.readdirSync(exp)) {
      if (!n.startsWith(".flyttas-")) continue;
      const orig = path.join(exp, n.slice(".flyttas-".length));
      if (lst(orig)) { logg(`${d.namn}/${n} står kvar: ${path.basename(orig)} finns redan`); continue; }
      try { fs.renameSync(path.join(exp, n), orig); logg(`${d.namn}/${n} fick tillbaka sitt namn efter en avbruten körning`); }
      catch (e) { logg(`${d.namn}/${n} kunde inte få tillbaka sitt namn: ${e.code ?? e.message}`); }
    }
  }
}

// Flyttar en fil. Svar: null när den flyttats, annars skälet. Filen ligger alltid kvar på E: när något går fel.
export function flytta(f, m) {
  const st = fs.statSync(f.src, { bigint: true });
  const tmp = path.join(path.dirname(f.src), `.flyttas-${f.namn}`);
  try { fs.renameSync(f.src, tmp); }
  catch (e) { return `används (${e.code ?? e.message})`; }
  const kopia = `${f.dst}.kopia`;
  try {
    fs.mkdirSync(path.dirname(f.dst), { recursive: true });
    fs.copyFileSync(tmp, kopia);
    const tid = new Date(Number(st.mtimeMs));
    fs.utimesSync(kopia, tid, tid);
    fs.renameSync(kopia, f.dst);
    const ny = fs.statSync(f.dst);
    if (BigInt(ny.size) !== st.size || Math.abs(ny.mtimeMs - Number(st.mtimeMs)) > TOLERANS_MS) {
      fs.rmSync(f.dst, { force: true });
      throw new Error(`kopian stämmer inte: ${ny.size} byte, ${new Date(ny.mtimeMs).toISOString()}`);
    }
    fs.appendFileSync(manifestFil(m), `${new Date(m.nu()).toISOString()}\t${snedstreck(f.src)}\t${snedstreck(f.dst)}\t${st.size}\t${st.mtimeNs}\n`);
    fs.rmSync(tmp);
    return null;
  } catch (e) {
    try { fs.rmSync(kopia, { force: true }); } catch { /* finns inte */ }
    if (lst(tmp) && !lst(f.src)) { try { fs.renameSync(tmp, f.src); } catch { /* aterstall tar den nästa gång */ } }
    return `fel: ${e.message}`;
  }
}

// Tar bort ett mellansteg. Svar: null när det är borta, annars skälet. Raden «raderad» utan mål i manifestet gör att
// `tillbaka` inte hämtar en äldre kopia från D: i dess ställe.
export function radera(f, m) {
  const tmp = path.join(path.dirname(f.src), `.flyttas-${f.namn}`);
  try { fs.renameSync(f.src, tmp); }
  catch (e) { return `används (${e.code ?? e.message})`; }
  try {
    fs.mkdirSync(m.mapp, { recursive: true });
    fs.appendFileSync(manifestFil(m), `${new Date(m.nu()).toISOString()}\t${snedstreck(f.src)}\t\t${f.byte}\traderad\n`);
    fs.rmSync(tmp);
    return null;
  } catch (e) {
    if (lst(tmp) && !lst(f.src)) { try { fs.renameSync(tmp, f.src); } catch { /* aterstall tar den nästa gång */ } }
    return `fel: ${e.message}`;
  }
}

function lasManifest(m) {
  try {
    return fs.readFileSync(manifestFil(m), "utf8").split(/\r?\n/).filter(Boolean)
      .map((r) => { const [tid, src, dst, byte, ns] = r.split("\t"); return { tid, src, dst, byte: +byte, ns }; });
  } catch { return []; }
}

// Kopior som flytten lagt på D: och som legat där i 30 dagar tas bort (Rickard 2026-12-12 på kortet om D:: «Radera
// efter 30 dagar»). Bara filer med en flyttrad i manifestet, i D:/Fran-E-<datum>/Matematikvideos/, med manifestets
// storlek. Allt annat på D: rörs aldrig. Varje borttagen fil får en rad «raderad» i manifestet, så att `tillbaka` vet
// att den är borta och delbygget gör hela steget. Svar: [{ dst, byte, src }].
export function rensaD(m, { torr = false, logg = () => {} } = {}) {
  const senaste = new Map();
  for (const r of lasManifest(m)) senaste.set(normal(r.dst), r);
  const ut = [];
  const malRot = path.resolve(m.mal);
  for (const r of senaste.values()) {
    if (r.ns === "raderad") continue;
    const flyttad = Date.parse(r.tid);
    if (!Number.isFinite(flyttad) || m.nu() - flyttad < SPARA_D) continue;
    const dst = path.resolve(r.dst);
    const rel = path.relative(malRot, dst);
    if (!rel || rel.startsWith("..") || path.isAbsolute(rel) || !/^Fran-E-\d{4}-\d{2}-\d{2}[\\/]Matematikvideos[\\/]/.test(rel)) { logg(`står kvar på D:, utanför Fran-E-*/Matematikvideos: ${snedstreck(r.dst)}`); continue; }
    const st = lst(dst);
    if (!st) continue;
    if (!st.isFile() || st.size !== r.byte) { logg(`står kvar på D:, inte samma fil som flyttades: ${snedstreck(r.dst)}`); continue; }
    if (torr) { ut.push({ dst, byte: r.byte, src: r.src }); continue; }
    try { fs.rmSync(dst); }
    catch (e) { logg(`kunde inte ta bort ${snedstreck(r.dst)} på D:: ${e.code ?? e.message}`); continue; }
    fs.appendFileSync(manifestFil(m), `${new Date(m.nu()).toISOString()}\t${snedstreck(r.src)}\t${snedstreck(r.dst)}\t${r.byte}\traderad\n`);
    fs.appendFileSync(path.join(m.mapp, "stadning.log"), `${new Date(m.nu()).toLocaleString("sv-SE")}  -  tog bort ${snedstreck(r.dst)} på D: (${gb(r.byte)}), flyttad ${datum(flyttad)}\n`);
    // Tomma mappar upp till och med Fran-E-<datum> tas bort. En mapp med annat i står kvar.
    let d = path.dirname(dst);
    while (path.relative(malRot, d) && !path.relative(malRot, d).startsWith("..")) {
      try { fs.rmdirSync(d); } catch { break; }
      d = path.dirname(d);
    }
    ut.push({ dst, byte: r.byte, src: r.src });
  }
  return ut;
}

// Var på D: ligger filen? mapp är sökvägen under roten. Svar: { dst, ns } (ns bara när manifestet har den exakta
// tiden), eller null.
function hittaPaD(m, mapp, namn) {
  const mal = normal(path.join(m.rot, mapp, "assets", "export", namn));
  const alla = lasManifest(m).filter((r) => normal(r.src) === mal);
  if (alla.length && !alla.at(-1).dst) return null;
  const rader = alla.filter((r) => lst(r.dst)?.isFile());
  if (rader.length) { const r = rader.at(-1); return { dst: r.dst, ns: r.ns, byte: r.byte }; }
  // Flyttat innan manifestet fanns (12/12 för hand): den nyaste mappen Fran-E-*.
  let bast = null;
  for (const d of fs.readdirSync(m.mal)) {
    if (!/^Fran-E-\d{4}-\d{2}-\d{2}$/.test(d)) continue;
    const p = path.join(m.mal, d, "Matematikvideos", mapp, "assets", "export", namn);
    if (lst(p)?.isFile() && (!bast || d > bast.d)) bast = { d, dst: p };
  }
  return bast && { dst: bast.dst, ns: null, byte: lst(bast.dst).size };
}

// Sätter ändringstiden exakt, i nanosekunder, med Pythons os.utime. Svar: true när den blev exakt.
function sattTid(fil, ns, m) {
  const r = spawnSync(m.python, ["-I", "-c", "import os,sys; n=int(sys.argv[2]); os.utime(sys.argv[1], ns=(n, n))", fil, String(ns)], { encoding: "utf8", windowsHide: true, timeout: 60_000 });
  if (r.status === 0 && String(fs.statSync(fil, { bigint: true }).mtimeNs) === String(ns)) return true;
  const tid = new Date(Number(BigInt(ns) / 1_000_000n));
  fs.utimesSync(fil, tid, tid);
  return false;
}

// Lägger tillbaka flyttade filer i en byggmapp, när de saknas på E:. Kopian på D: tas bort efteråt.
// mapp är byggmappens namn eller hela sökvägen (bygg-varvD.sh skickar P, som kan vara en kopia längre ner).
export function tillbaka(m, mapp, namn = []) {
  const p = path.isAbsolute(mapp) ? path.resolve(mapp) : path.join(m.rot, mapp);
  const N = path.basename(p);
  const rel = path.relative(m.rot, p);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) return [];
  const lista = namn.length ? namn : [`${N}-1080p-varvD.mp4`, `${N}-1080p-varvD-filmiskt.mp4`];
  const svar = [];
  if (!enDir(path.join(p, "assets", "export")) || !enDir(m.mal)) return svar;
  for (const n of lista) {
    const ut = path.join(p, "assets", "export", n);
    if (lst(ut)) continue;
    const kalla = hittaPaD(m, rel, n);
    if (!kalla) {
      const mal = normal(path.join(m.rot, rel, "assets", "export", n));
      const r = lasManifest(m).filter((x) => normal(x.src) === mal).at(-1);
      if (r?.ns === "raderad") console.log(`${n} togs bort ${datum(Date.parse(r.tid))} ${r.dst ? "från D: efter 30 dagar" : "efter utläggningen"}: delbygget gör hela steget`);
      continue;
    }
    const tmp = path.join(p, "assets", "export", `.tillbaka-${n}`);
    try {
      fs.copyFileSync(kalla.dst, tmp);
      const exakt = kalla.ns ? sattTid(tmp, kalla.ns, m) : (() => { const t = fs.statSync(kalla.dst).mtime; fs.utimesSync(tmp, t, t); return false; })();
      if (fs.statSync(tmp).size !== fs.statSync(kalla.dst).size) throw new Error("kopian har fel storlek");
      fs.renameSync(tmp, ut);
      fs.rmSync(kalla.dst);
      svar.push({ namn: n, fran: kalla.dst, exakt });
      console.log(`${n} tillbaka från ${snedstreck(kalla.dst)}${exakt ? "" : " (ändringstiden inte exakt: delbygget gör hela steget)"}`);
    } catch (e) {
      try { fs.rmSync(tmp, { force: true }); } catch { /* finns inte */ }
      console.log(`${n} kunde inte läggas tillbaka från ${snedstreck(kalla.dst)}: ${e.message}`);
    }
  }
  return svar;
}

// ─── En körning ───────────────────────────────────────────────────────────────────────────────────────────

// En flytt i taget. Filen med pid är kvarlämnad när processen är borta eller filen är äldre än tre timmar.
function tagLas(m) {
  const fil = path.join(m.mapp, "flytt.pid");
  fs.mkdirSync(m.mapp, { recursive: true });
  for (let i = 0; i < 2; i++) {
    try { fs.writeFileSync(fil, String(process.pid), { flag: "wx" }); return fil; }
    catch (e) {
      if (e.code !== "EEXIST") throw e;
      let lever = false;
      try { process.kill(+fs.readFileSync(fil, "utf8"), 0); lever = Date.now() - lst(fil).mtimeMs < 3 * TIMME; } catch { /* borta */ }
      if (lever) return null;
      try { fs.unlinkSync(fil); } catch { /* någon annan hann */ }
    }
  }
  return null;
}

// Kopierar den här filen till _stadning/flytta-exporter.mjs, som bygget anropar, när den där är äldre.
function installera(m) {
  const egen = fileURLToPath(import.meta.url);
  const dit = path.join(m.mapp, "flytta-exporter.mjs");
  if (normal(path.resolve(egen)) === normal(path.resolve(dit))) return;
  let dar = 0;
  try { dar = +(fs.readFileSync(dit, "utf8").match(/export const VERSION = (\d+)/)?.[1] ?? 0); } catch { /* finns inte */ }
  if (dar >= VERSION && lst(dit)) return;
  fs.mkdirSync(m.mapp, { recursive: true });
  fs.copyFileSync(egen, `${dit}.${process.pid}.tmp`);
  fs.renameSync(`${dit}.${process.pid}.tmp`, dit);
}

export async function kor(m, { torr = false, omDags = false } = {}) {
  const senastFil = path.join(m.mapp, "flytt-senast.json");
  if (omDags) {
    let senast = 0;
    try { senast = JSON.parse(fs.readFileSync(senastFil, "utf8")).tid ?? 0; } catch { /* första gången */ }
    if (m.nu() - senast < MELLAN) return { hoppade: "förra körningen var för mindre än sex timmar sedan" };
  }
  const las = torr ? null : tagLas(m);
  if (!torr && !las) return { hoppade: "en annan flytt kör" };
  const stamp = new Date(m.nu()).toISOString().replace(/[:.]/g, "-");
  const loggFil = path.join(m.mapp, "flytt", `${stamp}${torr ? "-torr" : ""}.log`);
  fs.mkdirSync(path.dirname(loggFil), { recursive: true });
  const logg = (t) => { fs.appendFileSync(loggFil, `${new Date().toLocaleString("sv-SE")}  ${t}\n`); if (m.skriv) console.log(t); };
  try {
    if (!torr) { try { installera(m); } catch (e) { logg(`kunde inte installera kopian för bygget: ${e.message}`); } }
    if (!torr) fs.writeFileSync(senastFil, JSON.stringify({ tid: m.nu(), klar: false }));
    if (!enDir(m.mal)) { logg(`STANNADE: ${m.mal} finns inte`); return { stannade: `${m.mal} finns inte`, loggFil }; }
    const foreE = m.ledigt(m.rot);
    const foreD = m.ledigt(m.mal);
    logg(`${torr ? "TORRKÖRNING, inget flyttas. " : ""}Ledigt före: E: ${gb(foreE)}, D: ${gb(foreD)}`);
    if (!torr) aterstall(m, logg);
    const raderade = rensaD(m, { torr, logg });
    const raderatByte = raderade.reduce((s, r) => s + r.byte, 0);
    for (const r of raderade) logg(`${torr ? "tas bort" : "borttagen"} på D: ${gb(r.byte)}  ${snedstreck(r.dst)} (äldre än 30 dagar)`);
    logg(`${raderade.length} filer ${torr ? "att ta bort" : "borttagna"} på D:, ${gb(raderatByte)}`);
    const plan = await planera(m);
    for (const k of plan.kvar) logg(`står kvar: ${k}`);
    const summa = plan.filer.reduce((s, f) => s + f.byte, 0);
    logg(`${plan.filer.length} filer att flytta eller ta bort, ${gb(summa)}`);
    let antal = 0, byte = 0, borta = 0, bortaByte = 0, hoppade = 0, stannade = null;
    for (const [i, f] of plan.filer.entries()) {
      const rel = `${f.mapp}/assets/export/${f.namn}`;
      if (torr) { logg(`${f.dst ? "flyttas " : "tas bort"} ${gb(f.byte).padStart(9)}  ${rel}${f.dst ? `  ->  ${snedstreck(f.dst)}` : ""}`); continue; }
      if (!f.dst) {
        const fel = radera(f, m);
        if (fel) { hoppade++; logg(`${i + 1}/${plan.filer.length} står kvar, ${fel}: ${rel}`); continue; }
        borta++; bortaByte += f.byte;
        logg(`${i + 1}/${plan.filer.length} borttagen ${gb(f.byte)}: ${rel}`);
        continue;
      }
      // Full disk på D: stoppar bara flytten: mellanstegen tas bort ändå.
      if (stannade || m.ledigt(m.mal) - f.byte < MARGINAL_D) { if (!stannade) logg(`STANNADE: ${(stannade = `D: skulle få mindre än ${gb(MARGINAL_D)} ledigt`)}`); continue; }
      const fel = flytta(f, m);
      if (fel) { hoppade++; logg(`${i + 1}/${plan.filer.length} står kvar, ${fel}: ${rel}`); continue; }
      antal++; byte += f.byte;
      logg(`${i + 1}/${plan.filer.length} flyttad ${gb(f.byte)}, totalt ${gb(byte)}: ${rel}`);
    }
    if (torr) return { plan, raderade, loggFil };
    const efterE = m.ledigt(m.rot);
    logg(`KLART flyttade=${antal} hoppade=${hoppade} GB=${gb(byte)} borttagna på E:=${borta} (${gb(bortaByte)}) raderade på D:=${raderade.length} (${gb(raderatByte)}). Ledigt efter: E: ${gb(efterE)}, D: ${gb(m.ledigt(m.mal))}`);
    fs.writeFileSync(senastFil, JSON.stringify({ tid: m.nu(), klar: true, antal, byte, borta, bortaByte, raderade: raderade.length, logg: snedstreck(loggFil) }));
    if (antal || borta || raderade.length) {
      if (borta) fs.appendFileSync(path.join(m.mapp, "stadning.log"), `${new Date(m.nu()).toLocaleString("sv-SE")}  -  tog bort ${borta} mellansteg, ${gb(bortaByte)}, se ${snedstreck(loggFil)}\n`);
      if (antal) fs.appendFileSync(path.join(m.mapp, "stadning.log"), `${new Date(m.nu()).toLocaleString("sv-SE")}  -  flyttade ${antal} exporter, ${gb(byte)}, till ${snedstreck(m.mal)}Fran-E-${datum(m.nu())}, se ${snedstreck(loggFil)}\n`);
      const d = new Date(m.nu());
      const mapparna = [...new Set(plan.filer.filter((f) => f.dst).map((f) => f.mapp))];
      const text = `\n## Exporterna städade ${d.getDate()}/${d.getMonth() + 1}: ${borta} mellansteg borta (${gb(bortaByte)}), ${antal} utbytta till D: (${gb(byte)})${raderade.length ? `, ${raderade.length} gamla borttagna på D:` : ""} (${datum(m.nu())})\n\n`
        + `Av sig själv efter utläggning (verktyg/flytta-exporter.mjs, Rickard 22/12 «Ja, bygg den», 12/12 «Flytta efter utläggning» och «Radera efter 30 dagar»). `
        + `${antal ? `Utbytta versioner ur ${mapparna.length} byggmappar till D:\\Fran-E-${datum(m.nu())}\\Matematikvideos\\. ` : ""}`
        + `${raderade.length ? `${raderade.length} kopior äldre än 30 dagar borttagna på D:, ${gb(raderatByte)}. ` : ""}Ledigt på E: ${gb(foreE)} före, ${gb(efterE)} efter. `
        + `${hoppade ? `${hoppade} filer stod kvar. ` : ""}${stannade ? `Stannade: ${stannade}. ` : ""}Loggen: ${snedstreck(loggFil)}.\n`;
      try { fs.appendFileSync(m.minneFil, text); } catch (e) { logg(`raden i minnet kunde inte skrivas: ${e.message}`); }
    }
    return { antal, byte, borta, hoppade, stannade, raderade: raderade.length, foreE, efterE, loggFil };
  } finally {
    if (las) try { fs.unlinkSync(las); } catch { /* redan borta */ }
  }
}

// ─── Den riktiga omgivningen ──────────────────────────────────────────────────────────────────────────────

function gh(...a) {
  const r = spawnSync("gh", a, { encoding: "utf8", timeout: 180_000, maxBuffer: 256 * 1024 * 1024, windowsHide: true });
  if (r.status !== 0) throw new Error(`gh ${a[0]} föll: ${(r.stderr ?? "").trim().slice(0, 200)}`);
  return r.stdout;
}

export function verkligMiljo() {
  return {
    rot: ROT,
    mal: MAL,
    mapp: path.join(ROT, "_stadning"),
    minneFil: MINNE,
    python: "python",
    skriv: true,
    nu: () => Date.now(),
    // Filmerna i videor.json på main, med releasens storlek och tid. Svar: [{ id, projekt, tagg, storlek, publicerad }].
    async filmer() {
      const videor = JSON.parse(gh("api", "-H", "Accept: application/vnd.github.raw+json", `repos/${REPO}/contents/public/videor.json?ref=main`)).videor;
      const register = new Map(JSON.parse(gh("api", "-H", "Accept: application/vnd.github.raw+json", `repos/${REPO}/contents/register.json?ref=main`)).map((v) => [v.id, String(v.projekt ?? "").replace(/^\.\.\//, "")]));
      const releaser = new Map(gh("api", "--paginate", `repos/${REPO}/releases?per_page=100`, "--jq", ".[] | {t: .tag_name, p: .published_at, a: [.assets[] | {n: .name, s: .size}]} | @json")
        .split("\n").filter(Boolean).map((r) => JSON.parse(r)).map((r) => [r.t, r]));
      const ut = [];
      for (const v of videor) {
        const k = /\/releases\/download\/([^/]+)\/([^/]+)$/.exec(String(v.fil ?? ""));
        if (!k) continue;
        const rel = releaser.get(decodeURIComponent(k[1]));
        const asset = rel?.a.find((a) => a.n === decodeURIComponent(k[2]));
        if (!rel || !asset) continue;
        const projekt = register.get(v.id) ?? "";
        ut.push({ id: v.id, projekt: /^[\w.-]+$/.test(projekt) && !/^(vt-|_|\.)/.test(projekt) ? projekt : null, tagg: rel.t, storlek: asset.s, publicerad: Date.parse(rel.p) });
      }
      if (ut.length < 10) throw new Error(`bara ${ut.length} utlagda filmer hittades, något är fel med svaren från GitHub`);
      return ut;
    },
    jobb() {
      const fil = path.join(process.env.LOCALAPPDATA ?? "C:/Users/bolun/AppData/Local", "Dirigent", "jobb.json");
      try { return JSON.parse(fs.readFileSync(fil, "utf8")).jobb ?? []; }
      catch (e) { if (e.code === "ENOENT") return []; throw e; }
    },
    processer() {
      const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { \"$($_.ProcessId)`t$($_.CommandLine)\" }"], { encoding: "utf8", timeout: 60_000, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
      if (r.status !== 0) throw new Error((r.stderr ?? "").trim().slice(0, 200) || "powershell föll");
      return r.stdout.split("\n").map((s) => s.trim()).filter(Boolean)
        .filter((s) => !s.startsWith(`${process.pid}\t`) && !/Get-CimInstance Win32_Process/.test(s));
    },
    ledigt(p) { const s = fs.statfsSync(p); return s.bavail * s.bsize; },
  };
}

// ─── Provet ───────────────────────────────────────────────────────────────────────────────────────────────

async function prov() {
  let fel = 0;
  const kolla = (namn, ok) => { if (!ok) fel++; console.log(`${ok ? "rätt" : "FEL "}  ${namn}`); };
  const bas = fs.mkdtempSync(path.join(os.tmpdir(), "flytta-prov-"));
  const NU = Date.parse("2026-12-20T03:00:00Z");
  const H = TIMME;
  const rot = path.join(bas, "E"), mal = path.join(bas, "D");
  fs.mkdirSync(mal, { recursive: true });
  const jobb = [{ status: "kor", titel: "Bygg dd", mapp: rot, kommando: "N=dd-nyrost VER=x bash bygg-varvD.sh", logg: "" }];
  const processer = [`123\tpython E:/x/cc-nyrost/cache/varvD/montera.py --in a.mp4`];
  const m = { rot, mal, mapp: path.join(rot, "_stadning"), minneFil: path.join(bas, "minne.md"), python: "python", nu: () => NU,
    filmer: async () => filmer, jobb: () => jobb, processer: () => processer, ledigt: () => 500 * GIB };
  const filmer = [
    { id: "aa", projekt: "aa-nyrost", storlek: 111, publicerad: NU - 3 * DYGN },
    { id: "cc", projekt: "cc-nyrost", storlek: 222, publicerad: NU - 3 * DYGN },
    { id: "dd", projekt: "dd-nyrost", storlek: 333, publicerad: NU - 3 * DYGN },
    { id: "ee", projekt: "ee-och-annat", storlek: 4444, publicerad: NU - 3 * DYGN },
    { id: "ff", projekt: "ff-nyrost", storlek: 555, publicerad: NU - 3 * DYGN },
  ];
  const fil = (rel, alder, byte = 1000) => {
    const p = path.join(rot, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, Buffer.alloc(byte, 7));
    const t = new Date(NU - alder);
    fs.utimesSync(p, t, t);
    return p;
  };
  const gammal = 4 * DYGN;
  // aa: utlagd. Ett ungt ingångsklipp, ett varvD-filmiskt byggt efter releasen och en okänd fil står kvar.
  fil("aa-nyrost/assets/export/aa-nyrost-1080p.mp4", gammal);
  const aaVarvD = fil("aa-nyrost/assets/export/aa-nyrost-1080p-varvD.mp4", gammal, 1500);
  fil("aa-nyrost/assets/export/utgar-1797014135059-aa-nyrost-1080p.mp4", gammal);
  fil("aa-nyrost/assets/export/aa-nyrost-1080p-ingang.mp4", 2 * H);
  fil("aa-nyrost/assets/export/aa-nyrost-1080p-varvD-filmiskt.mp4", 2 * DYGN);
  fil("aa-nyrost/assets/export/aa-nyrost-1080p-filmiskt.mp4", gammal);
  fil("aa-nyrost/assets/export/aa-nyrost-1080p-ingang-ljud.mp4", gammal);
  // bb: inte utlagd.
  fil("bb-nyrost/assets/export/bb-nyrost-1080p-varvD.mp4", gammal);
  // cc: en process rör mappen. dd: ett jobb i kön rör mappen.
  fil("cc-nyrost/assets/export/cc-nyrost-1080p-varvD.mp4", gammal);
  fil("dd-nyrost/assets/export/dd-nyrost-1080p-varvD.mp4", gammal);
  // ee2-arbete: en arbetskopia vars cache/release har releasens storlek, fast register.json säger ee-och-annat.
  fil("ee2-arbete/assets/export/ee2-arbete-1080p-klipp.mp4", gammal);
  fil("ee2-arbete/cache/release-v3/ee2-arbete-1080p.mp4", gammal, 4444);
  // ff: varvD-filen är öppen i en annan process (Python öppnar utan delning av borttag, så namnbytet nekas).
  const ffOppen = fil("ff-nyrost/assets/export/ff-nyrost-1080p-varvD.mp4", gammal);
  fil("ff-nyrost/assets/export/ff-nyrost-1080p-ingang.mp4", gammal);
  // D:: en kopia äldre än 30 dagar i manifestet tas bort. En yngre, en som saknas i manifestet, en utanför Fran-E-*
  // och en med annan storlek än manifestets står kvar.
  const paDgammal = (rel, byte = 800) => { const p = path.join(mal, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, Buffer.alloc(byte, 3)); return p; };
  const dGammal = paDgammal("Fran-E-2026-11-15/Matematikvideos/gg-nyrost/assets/export/gg-nyrost-1080p-varvD.mp4");
  const dUng = paDgammal("Fran-E-2026-11-22/Matematikvideos/hh-nyrost/assets/export/hh-nyrost-1080p-varvD.mp4");
  const dOkand = paDgammal("Fran-E-2026-11-01/Matematikvideos/ii-nyrost/assets/export/ii-nyrost-1080p-varvD.mp4");
  const dUtanfor = paDgammal("Topaz/gammal-1080p-varvD.mp4");
  const dAnnan = paDgammal("Fran-E-2026-11-10/Matematikvideos/jj-nyrost/assets/export/jj-nyrost-1080p-varvD.mp4", 801);
  fs.mkdirSync(m.mapp, { recursive: true });
  const rad = (alder, src, dst, byte = 800) => `${new Date(NU - alder).toISOString()}\t${snedstreck(path.join(rot, src))}\t${snedstreck(dst)}\t${byte}\t1\n`;
  fs.writeFileSync(path.join(m.mapp, "flyttat.tsv"), rad(31 * DYGN, "gg-nyrost/assets/export/gg-nyrost-1080p-varvD.mp4", dGammal)
    + rad(29 * DYGN, "hh-nyrost/assets/export/hh-nyrost-1080p-varvD.mp4", dUng)
    + rad(40 * DYGN, "kk/assets/export/gammal-1080p-varvD.mp4", dUtanfor)
    + rad(40 * DYGN, "jj-nyrost/assets/export/jj-nyrost-1080p-varvD.mp4", dAnnan));
  fs.mkdirSync(path.join(rot, "gg-nyrost", "assets", "export"), { recursive: true });
  // vt-klonen och _-mappar rörs aldrig.
  fil("vt-x/assets/export/vt-x-1080p-varvD.mp4", gammal);
  // Ändringstider på mapparna: inget ska räknas som ändrat de senaste 15 minuterna.
  const sattMappar = (p) => { for (const n of fs.readdirSync(p)) { const q = path.join(p, n); if (enDir(q)) { sattMappar(q); const t = new Date(NU - gammal); fs.utimesSync(q, t, t); } } };
  sattMappar(rot);
  const exakt = fs.statSync(aaVarvD, { bigint: true }).mtimeNs;

  const hall = spawn("python", ["-I", "-c", "import sys,time; f=open(sys.argv[1],'rb'); print('oppen', flush=True); time.sleep(20)", ffOppen], { stdio: ["ignore", "pipe", "ignore"] });
  await new Promise((r) => { hall.stdout.on("data", r); setTimeout(r, 5000); });
  try {
    const finns = (rel) => !!lst(path.join(rot, rel));
    const paD = (mapp, n) => !!lst(malVag(m, mapp, n));
    const torr = await kor(m, { torr: true });
    kolla("torrkörningen flyttar inget", finns("aa-nyrost/assets/export/aa-nyrost-1080p-varvD.mp4") && !lst(path.join(mal, `Fran-E-${datum(NU)}`)));
    kolla("torrkörningen hittar sju filer", torr.plan.filer.length === 7);
    const r = await kor(m);
    kolla("en utbytt flyttad, fem mellansteg borttagna (den öppna står kvar)", r.antal === 1 && r.borta === 5 && r.hoppade === 1);
    const bort = (mapp, n) => !finns(`${mapp}/assets/export/${n}`) && !paD(mapp, n);
    kolla("varvD äldre än ett dygn borttagen", bort("aa-nyrost", "aa-nyrost-1080p-varvD.mp4"));
    kolla("utgar flyttad", paD("aa-nyrost", "utgar-1797014135059-aa-nyrost-1080p.mp4"));
    kolla("ingang-ljud borttagen", bort("aa-nyrost", "aa-nyrost-1080p-ingang-ljud.mp4"));
    kolla("råexporten borttagen", bort("aa-nyrost", "aa-nyrost-1080p.mp4"));
    kolla("fil yngre än ett dygn står kvar", finns("aa-nyrost/assets/export/aa-nyrost-1080p-ingang.mp4"));
    kolla("fil byggd efter releasen står kvar", finns("aa-nyrost/assets/export/aa-nyrost-1080p-varvD-filmiskt.mp4"));
    kolla("okänt namn står kvar", finns("aa-nyrost/assets/export/aa-nyrost-1080p-filmiskt.mp4"));
    kolla("film som inte är utlagd står kvar", finns("bb-nyrost/assets/export/bb-nyrost-1080p-varvD.mp4"));
    kolla("mapp som en process rör står kvar", finns("cc-nyrost/assets/export/cc-nyrost-1080p-varvD.mp4"));
    kolla("mapp som ett jobb i kön rör står kvar", finns("dd-nyrost/assets/export/dd-nyrost-1080p-varvD.mp4"));
    kolla("arbetskopia med releasens storlek städad", bort("ee2-arbete", "ee2-arbete-1080p-klipp.mp4"));
    kolla("öppen fil står kvar, med sitt namn", finns("ff-nyrost/assets/export/ff-nyrost-1080p-varvD.mp4") && !finns("ff-nyrost/assets/export/.flyttas-ff-nyrost-1080p-varvD.mp4"));
    kolla("andra filen i samma mapp borttagen", bort("ff-nyrost", "ff-nyrost-1080p-ingang.mp4"));
    kolla("vt-klonen rörs inte", finns("vt-x/assets/export/vt-x-1080p-varvD.mp4"));
    kolla("manifestet har en ny flyttrad och fem borttagna", lasManifest(m).filter((x) => x.tid === new Date(NU).toISOString() && x.ns !== "raderad").length === 1 && lasManifest(m).filter((x) => x.tid === new Date(NU).toISOString() && x.ns === "raderad" && !x.dst).length === 5);
    kolla("D:: kopia äldre än 30 dagar borttagen", r.raderade === 1 && !lst(dGammal) && !lst(path.join(mal, "Fran-E-2026-11-15")));
    kolla("D:: borttagen fil står i manifestet", lasManifest(m).some((x) => x.ns === "raderad" && normal(x.dst) === normal(dGammal)));
    kolla("D:: borttagen fil står i stadning.log", /tog bort .*gg-nyrost-1080p-varvD\.mp4 på D:/.test(fs.readFileSync(path.join(m.mapp, "stadning.log"), "utf8")));
    kolla("D:: kopia yngre än 30 dagar står kvar", !!lst(dUng));
    kolla("D:: fil som saknas i manifestet står kvar", !!lst(dOkand));
    kolla("D:: fil utanför Fran-E-* står kvar", !!lst(dUtanfor));
    kolla("D:: fil med annan storlek än manifestets står kvar", !!lst(dAnnan));
    kolla("tillbaka efter borttagningen lägger inget och faller inte", tillbaka(m, "gg-nyrost").length === 0 && !lst(path.join(rot, "gg-nyrost", "assets", "export", "gg-nyrost-1080p-varvD.mp4")));
    kolla("raden i minnet skrevs", /Exporterna städade 20\/12: 5 mellansteg borta .*, 1 utbytta till D:/.test(fs.readFileSync(m.minneFil, "utf8")));
    kolla("rader i stadning.log", /tog bort 5 mellansteg/.test(fs.readFileSync(path.join(m.mapp, "stadning.log"), "utf8")) && /flyttade 1 exporter/.test(fs.readFileSync(path.join(m.mapp, "stadning.log"), "utf8")));
    kolla("--om-dags hoppar inom sex timmar", (await kor(m, { omDags: true })).hoppade !== undefined);
    // Ett borttaget mellansteg hämtas inte ur en äldre kopia på D:.
    const aldre = path.join(mal, "Fran-E-2026-12-12", "Matematikvideos", "aa-nyrost", "assets", "export", "aa-nyrost-1080p-varvD.mp4");
    fs.mkdirSync(path.dirname(aldre), { recursive: true });
    fs.writeFileSync(aldre, "gammal");
    kolla("tillbaka hämtar ingen gammal kopia av ett borttaget mellansteg", tillbaka(m, "aa-nyrost").length === 0 && !finns("aa-nyrost/assets/export/aa-nyrost-1080p-varvD.mp4") && !!lst(aldre));
    // Bygget får tillbaka en flyttad fil, med exakt samma ändringstid, och kopian på D: tas bort.
    const flyttad = paDgammal("Fran-E-2026-11-22/Matematikvideos/gg-nyrost/assets/export/gg-nyrost-1080p-varvD-filmiskt.mp4");
    fs.appendFileSync(path.join(m.mapp, "flyttat.tsv"), `${new Date(NU).toISOString()}\t${snedstreck(path.join(rot, "gg-nyrost/assets/export/gg-nyrost-1080p-varvD-filmiskt.mp4"))}\t${snedstreck(flyttad)}\t800\t${exakt}\n`);
    const tb = tillbaka(m, "gg-nyrost");
    const tillbakaFil = path.join(rot, "gg-nyrost", "assets", "export", "gg-nyrost-1080p-varvD-filmiskt.mp4");
    kolla("tillbaka lägger en flyttad fil på plats", tb.length === 1 && !!lst(tillbakaFil) && !lst(flyttad));
    kolla("tillbaka ger exakt samma ändringstid", !!lst(tillbakaFil) && fs.statSync(tillbakaFil, { bigint: true }).mtimeNs === exakt);
    kolla("tillbaka rör inte en fil som redan finns", tillbaka(m, "aa-nyrost", ["aa-nyrost-1080p-varvD-filmiskt.mp4"]).length === 0);
    // En fil flyttad för hand 12/12 (utan manifest) hittas i den nyaste Fran-E-mappen.
    const hand = path.join(mal, "Fran-E-2026-12-12", "Matematikvideos", "bb-nyrost", "assets", "export", "bb-nyrost-1080p-varvD-filmiskt.mp4");
    fs.mkdirSync(path.dirname(hand), { recursive: true });
    fs.writeFileSync(hand, Buffer.alloc(900, 1));
    kolla("tillbaka hittar 12/12-flytten", tillbaka(m, "bb-nyrost").length === 1 && finns("bb-nyrost/assets/export/bb-nyrost-1080p-varvD-filmiskt.mp4") && !lst(hand));
    // Ett avbrutet namnbyte får tillbaka sitt namn nästa körning.
    const avbr = path.join(rot, "bb-nyrost", "assets", "export", ".flyttas-bb-nyrost-1080p-klipp.mp4");
    fs.writeFileSync(avbr, "x");
    await kor({ ...m, nu: () => NU + 7 * H });
    kolla("avbruten flytt får tillbaka sitt namn", finns("bb-nyrost/assets/export/bb-nyrost-1080p-klipp.mp4") && !lst(avbr));
    // För lite plats på D: stannar flytten innan något flyttas.
    fil("aa-nyrost/assets/export/utgar-2-aa-nyrost-1080p.mp4", gammal);
    const lite = await kor({ ...m, nu: () => NU + 14 * H, ledigt: () => 10 * GIB });
    kolla("för lite på D: stannar", !!lite.stannade && lite.antal === 0);
  } finally {
    hall.kill();
    await new Promise((r) => setTimeout(r, 300));
    fs.rmSync(bas, { recursive: true, force: true });
  }
  console.log(fel ? `${fel} fall fel` : "alla fall rätt");
  process.exit(fel ? 1 : 0);
}

// ─── Kommandon ────────────────────────────────────────────────────────────────────────────────────────────

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  process.chdir(os.tmpdir());
  if (argv[0] === "--prov") await prov();
  else if (argv[0] === "torr") await kor(verkligMiljo(), { torr: true });
  else if (argv[0] === "kor") { const r = await kor(verkligMiljo(), { omDags: argv.includes("--om-dags") }); if (typeof r.hoppade === "string") console.log(`Ingen flytt: ${r.hoppade}`); }
  else if (argv[0] === "tillbaka" && argv[1]) {
    // Bygget får aldrig falla för flytten: fel skrivs ut, slutkoden är alltid 0.
    try { tillbaka(verkligMiljo(), argv[1], argv.slice(2)); } catch (e) { console.log(`flytta-exporter tillbaka: ${e.message}`); }
  } else {
    console.log("Kommandon: torr · kor [--om-dags] · tillbaka <mapp> [<filnamn> ...] · --prov");
    process.exit(1);
  }
}
