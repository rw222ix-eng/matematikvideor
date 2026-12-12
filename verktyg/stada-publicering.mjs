/**
 * Städar efter en kontrollerad publicering (2026-11-04, Rickard: «Ja, ta bort det gamla»). Varje ny omgång
 * film lämnade 28–40 GB per dag kvar på E:, och inget tog bort det.
 *
 * Hooken vt-push (~/.claude/hooks/vt-push.mjs) startar steget efter varje push från en vt-klon. Steget ser
 * vilka filmer som fått en ny `fil` i public/videor.json, lägger dem i kön _stadning/ko.json och arbetar sedan
 * av kön i en egen process. För just de filmerna tas det här bort, och inget annat:
 *   - mapparna cache/release* i filmens byggmappar, utom den som har den utlagda filen, den nyaste och de som
 *     ändrats efter utläggningen
 *   - reservkopior: mappar i cachen med «fore» i namnet, orörda sedan utläggningen (inte i klipp, ingang,
 *     topaz, omni, varvD och delbygge, där klippen och byggets eget läge ligger)
 *   - klonen som publicerade, när den är ren, helt pushad och orörd i 2 timmar
 * assets/export rörs inte här (Rickard 2026-12-10: mellanexporterna står kvar, de gör nästa ombygge snabbare). Efter
 * anmälan flyttar flytta-exporter.mjs utlagda filmers utbytta versioner och mellanexporter som är äldre än ett dygn
 * till D:, högst en gång per sex timmar (Rickard 2026-12-12: «Flytta efter utläggning»).
 *
 * Byggmapparna (2026-12-10): bygget lägger releasen i <mapp>/cache/release-<VER>/<mapp>-1080p.mp4, ofta i en
 * arbetskopia som viete-nyrost och inte i projektet i register.json. Byggmappar är de mappar direkt under roten
 * vars cache/release* har en fil med releasens storlek och sha256 (GitHubs digest), och projektet i register.json.
 *
 * Först ska publiceringen vara kontrollerad: videor.json på main och live pekar på releasen, releasen har filen
 * med status uploaded, adressen svarar 206 med samma storlek, och en lokal kopia har samma storlek och sha256.
 * Annars tas inget bort. Filmens jobb får inte vara igång: inget jobb i Big Brain Clubs kö, ingen process
 * eller .las/appen som nämner en byggmapp, och ingen fil i dem ändrad de senaste 15 minuterna. Tar planen mer
 * än 30 GB, eller ligger något i den utanför en byggmapps cache, stannar steget utan att ta bort något och
 * skriver frågan i _stadning/stannade.txt. Junctions följs aldrig. Allt som tas bort, och allt som står kvar
 * och varför, skrivs i _stadning/stadning.log.
 *
 *   node verktyg/stada-publicering.mjs torr <film-id> [--klon <klon>]   visar vad som skulle tas bort, ändrar inget
 *   node verktyg/stada-publicering.mjs skarp <film-id> --ja             efter Rickards ja på en plan som stannade vid taket
 *   node verktyg/stada-publicering.mjs sopa                             arbetar av kön igen, till exempel efter en omstart
 *   node verktyg/stada-publicering.mjs --prov                           ska sluta med «alla fall rätt»
 *
 * Filen laddas ur klonen som publicerade och ligger i minnet medan klonen tas bort. Bara Node, inga npm-paket.
 */
import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { kor as flyttaExporter, verkligMiljo as flyttMiljo } from "./flytta-exporter.mjs";

const ROT = "E:/Matematikvideos";
const REPO = "rw222ix-eng/matematikvideor";
const ADRESS = /^https:\/\/github\.com\/rw222ix-eng\/matematikvideor\/releases\/download\/([^/]+)\/([^/]+)$/;
const LIVE = ["https://winterhalls-matte.pages.dev/videor.json", "https://rw222ix-eng.github.io/matematikvideor/videor.json"];
const MINUT = 60_000;
const TIMME = 60 * MINUT;
const STILLA_PROJEKT = 15 * MINUT;
const STILLA_KLON = 2 * TIMME;
const GE_UPP_KONTROLL = 2 * TIMME;
const GE_UPP_VANTAN = 24 * TIMME;
// Rickard 2026-12-10 (via samordnaren): tar städningen mer än så här, stannar den och frågar.
const TAK = 30e9;
// Ignorerade filer som bara är cache. Allt annat ignorerat, till exempel en .env, gör att klonen står kvar.
const OFARLIGT = /^(?:(?:.*\/)?__pycache__\/.*|verktyg\/\.venv\/.*|verktyg\/\.cache\/.*|kontroll\/node_modules\/.*)$/;

const lst = (p) => { try { return fs.lstatSync(p); } catch { return null; } };
const enDir = (p) => { const s = lst(p); return !!s && s.isDirectory() && !s.isSymbolicLink(); };
const gb = (b) => `${(b / 1e9).toFixed(2).replace(".", ",")} GB`;
const normal = (s) => String(s ?? "").replace(/\\/g, "/").toLowerCase();

// ─── Ta bort utan att följa en junction ───────────────────────────────────────────────────────────────────

// Node ser en junction som en symbolisk länk. Den tas bort med rmdir utan /s, så att målet står kvar.
function taBortLank(p) {
  if (process.platform === "win32") {
    const r = spawnSync("cmd", ["/c", "rmdir", path.resolve(p)], { stdio: "ignore", windowsHide: true });
    if (r.status === 0 && !lst(p)) return;
  }
  fs.unlinkSync(p);
}

export function storlek(p) {
  const s = lst(p);
  if (!s || s.isSymbolicLink()) return 0;
  if (!s.isDirectory()) return s.size;
  return fs.readdirSync(p).reduce((sum, n) => sum + storlek(path.join(p, n)), 0);
}

export function radera(p) {
  const s = lst(p);
  if (!s) return;
  if (s.isSymbolicLink()) return taBortLank(p);
  if (s.isDirectory()) {
    for (const n of fs.readdirSync(p)) radera(path.join(p, n));
    fs.rmdirSync(p);
    return;
  }
  // Gits objektfiler är skrivskyddade på Windows.
  if (!(s.mode & 0o200)) fs.chmodSync(p, 0o666);
  fs.unlinkSync(p);
}

// ─── Vad ska bort ─────────────────────────────────────────────────────────────────────────────────────────

// Svar: { bort, kvar: [[namn, skäl]] } av release-mapparna [{ namn, mtimeMs }] i en byggmapp. Ändrar inget.
// Mappen med den utlagda filen känns igen på filen (storlek och sha256), inte på namn eller tid, eftersom
// byggets VER (hb1, strk1, dann1) inte hänger ihop med releasens tagg (viete-v22). nyast är filmens nyaste
// mapp över alla byggmappar (null när den ligger i en annan byggmapp), annars den nyaste här.
export function valjReleaseMappar(mappar, utlagda, publicerad, nyast = mappar.reduce((a, b) => (!a || b.mtimeMs > a.mtimeMs ? b : a), null)?.namn) {
  const bort = [];
  const kvar = [];
  for (const x of mappar) {
    if (utlagda.has(x.namn)) kvar.push([x.namn, "har den utlagda filen"]);
    else if (x.namn === nyast) kvar.push([x.namn, "är den nyaste"]);
    else if (!(x.mtimeMs < publicerad)) kvar.push([x.namn, "är ändrad efter utläggningen"]);
    else bort.push(x.namn);
  }
  return { bort, kvar };
}

// Reservkopior: fore-<tid>, ut.fore-omg34, blak-fore-dintur, gamla-fore932, lager-fore.
export const arForeNamn = (namn) => /(?:^|[-._])fore(?=$|[-._\d])/i.test(namn);
// Mappar i cachen som aldrig söks igenom: klippen har kostat krediter, varvD och delbygge är byggets läge
// (kant-led-toning.py läser varvD/ram-fore), och release* tas av valjReleaseMappar.
const FORE_UTOM = /^(?:klipp|ingang|topaz|omni\d*|varvD|delbygge|release.*)$/i;

// Svar: [{ sokvag, rel }] för reservkopiorna i en cache, högst tre nivåer ner. Följer inga junctions.
export function foreMappar(cache) {
  const ut = [];
  const ga = (dir, rel, djup) => {
    let namn;
    try { namn = fs.readdirSync(dir); } catch { return; }
    for (const n of namn) {
      const p = path.join(dir, n);
      if (!enDir(p)) continue;
      const r = rel ? `${rel}/${n}` : n;
      if (!rel && FORE_UTOM.test(n)) continue;
      if (arForeNamn(n)) ut.push({ sokvag: p, rel: r });
      else if (djup < 3) ga(p, r, djup + 1);
    }
  };
  ga(cache, "", 1);
  return ut;
}

export function sha256(p) {
  const h = crypto.createHash("sha256");
  const fd = fs.openSync(p, "r");
  const buf = Buffer.alloc(16 * 1024 * 1024);
  try { for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) h.update(buf.subarray(0, n)); }
  finally { fs.closeSync(fd); }
  return h.digest("hex");
}

// En fil är den utlagda när storleken stämmer och, när GitHub har en digest, sha256 också.
function arUtlagd(p, k) {
  const s = lst(p);
  if (!s?.isFile() || s.size !== k.storlek) return false;
  if (!k.digest) return true;
  try { return sha256(p) === k.digest; } catch { return false; }
}

// Mappar direkt under roten som kan vara byggmappar: inte vt-kloner, inte _ och . (verktyg, kön, låsen).
function kandidatMappar(m) {
  let namn = [];
  try { namn = fs.readdirSync(m.rot); } catch { return []; }
  return namn.filter((n) => !/^(vt-|_|\.)/.test(n) && /^[\w.-]+$/.test(n)).map((n) => path.join(m.rot, n)).filter(enDir);
}

// Svar: [{ mapp, release }] för varje lokal kopia av den utlagda filen i en byggmapps cache/release*.
export function hittaKopior(k, m) {
  const ut = [];
  for (const mapp of kandidatMappar(m)) {
    const cache = path.join(mapp, "cache");
    if (!verkligKedja(mapp, "cache") || !enDir(cache)) continue;
    let namn;
    try { namn = fs.readdirSync(cache); } catch { continue; }
    for (const n of namn) {
      if (n !== "release" && !n.startsWith("release-")) continue;
      const rel = path.join(cache, n);
      if (!enDir(rel)) continue;
      let filer;
      try { filer = fs.readdirSync(rel); } catch { continue; }
      if (filer.some((f) => f.endsWith(".mp4") && arUtlagd(path.join(rel, f), k))) ut.push({ mapp, release: n });
    }
  }
  return ut;
}

// Sökvägar eller mappar som någon annan har hand om, en per rad i _stadning/rors-inte.txt.
function rorsInte(m) {
  try { return fs.readFileSync(path.join(m.mapp, "rors-inte.txt"), "utf8").split(/\r?\n/).map(normal).filter(Boolean); }
  catch { return []; }
}
const skyddad = (p, lista) => { const n = normal(path.resolve(p)); return lista.some((r) => n === r || n.startsWith(`${r}/`)); };
const inom = (p, dir) => normal(path.resolve(p)).startsWith(`${normal(path.resolve(dir))}/`);

const projektVag = (film, m) => path.join(m.rot, film.projekt);
const verkligKedja = (rot, ...delar) => { let p = rot; for (const d of delar) { p = path.join(p, d); if (lst(p) && !enDir(p)) return false; } return true; };

// Byggmapparna: de med en kopia av den utlagda filen och projektet i register.json, utan dubbletter.
export function byggMappar(film, k, m) {
  const ut = new Map();
  for (const x of k.kopior ?? []) ut.set(normal(path.resolve(x.mapp)), x.mapp);
  const p0 = projektVag(film, m);
  if (enDir(p0)) ut.set(normal(path.resolve(p0)), p0);
  return [...ut.values()];
}

// Stannar planen? Svar: skälet, eller null. Allt ska ligga i en byggmapps cache och rymmas under taket.
export function granskaPlan(plan, mappar, tak = TAK) {
  const utanfor = plan.poster.filter((p) => !mappar.some((d) => inom(p.sokvag, path.join(d, "cache"))));
  if (utanfor.length) return `${utanfor.length} sökvägar ligger utanför byggmapparnas cache, till exempel ${utanfor[0].sokvag}`;
  const summa = plan.poster.reduce((s, p) => s + p.byte, 0);
  if (summa > tak) return `planen tar ${gb(summa)}, mer än taket ${gb(tak)}`;
  return null;
}

// Svar: { poster: [{ sokvag, byte, sort }], kvar: [text], mappar }. Ändrar inget.
export function planera(film, k, m) {
  const poster = [];
  const kvar = [];
  const mappar = byggMappar(film, k, m);
  if (!mappar.length) return { poster, kvar: [`ingen byggmapp hittades för ${film.id}, inget rörs`], mappar };
  const andras = rorsInte(m);
  const rot = (p) => path.relative(m.rot, p).replace(/\\/g, "/");
  const releaser = new Map();
  let nyast = null;
  for (const mapp of mappar) {
    const cache = path.join(mapp, "cache");
    const lista = [];
    releaser.set(mapp, lista);
    if (!verkligKedja(mapp, "cache") || !enDir(cache)) continue;
    for (const n of fs.readdirSync(cache)) {
      if (n !== "release" && !n.startsWith("release-")) continue;
      const s = lst(path.join(cache, n));
      if (s.isSymbolicLink()) kvar.push(`${rot(cache)}/${n} är en länk eller junction, rörs inte`);
      else if (s.isDirectory()) {
        const x = { namn: n, mtimeMs: senasteAndring(path.join(cache, n), Infinity) };
        lista.push(x);
        if (!nyast || x.mtimeMs > nyast.x.mtimeMs) nyast = { mapp, x };
      }
    }
  }
  for (const mapp of mappar) {
    const cache = path.join(mapp, "cache");
    if (!verkligKedja(mapp, "cache")) { kvar.push(`${rot(cache)} är en länk eller junction, rörs inte`); continue; }
    if (!enDir(cache)) continue;
    const utlagda = new Set((k.kopior ?? []).filter((x) => normal(path.resolve(x.mapp)) === normal(path.resolve(mapp))).map((x) => x.release));
    const val = valjReleaseMappar(releaser.get(mapp), utlagda, k.publicerad, nyast?.mapp === mapp ? nyast.x.namn : null);
    for (const n of val.bort) {
      const p = path.join(cache, n);
      if (skyddad(p, andras)) kvar.push(`${rot(p)} står i rors-inte.txt, rörs inte`);
      else poster.push({ sokvag: p, byte: storlek(p), sort: "release" });
    }
    for (const [n, skal] of val.kvar) kvar.push(`${rot(cache)}/${n} ${skal}, står kvar`);
    for (const f of foreMappar(cache)) {
      if (skyddad(f.sokvag, andras)) kvar.push(`${rot(f.sokvag)} står i rors-inte.txt, rörs inte`);
      else if (!(senasteAndring(f.sokvag, Infinity) < k.publicerad)) kvar.push(`${rot(f.sokvag)} är ändrad efter utläggningen, står kvar`);
      else poster.push({ sokvag: f.sokvag, byte: storlek(f.sokvag), sort: "fore" });
    }
  }
  return { poster, kvar, mappar };
}

// ─── Kontrollerna ─────────────────────────────────────────────────────────────────────────────────────────

const nej = (skal) => ({ ok: false, skal });

// Publiceringen är kontrollerad: main och live pekar på releasen, filen stämmer i storlek, och en lokal kopia
// har samma storlek och sha256. Svaret har kopiorna, som säger vilka byggmappar som städas.
export async function kontrollera(film, m) {
  let fil;
  try { fil = (await m.videorOrigin()).find((v) => v.id === film.id)?.fil; }
  catch (e) { return nej(`videor.json på main gick inte att läsa: ${e.message}`); }
  if (!fil) return nej("videor.json på main saknar filmen eller dess fil");
  const a = String(fil).match(ADRESS);
  if (!a) return nej(`fil pekar inte på en release i repot: ${fil}`);
  const [, tagg, namn] = a;
  if (namn !== `${film.projekt}-1080p.mp4`) return nej(`filen heter ${namn}, väntat ${film.projekt}-1080p.mp4`);
  for (const url of m.live) {
    try {
      const post = (await m.videorLive(url)).find((v) => v.id === film.id);
      if (post?.fil !== fil) return nej(`${url} pekar inte på ${tagg} ännu`);
    } catch (e) { return nej(`${url} gick inte att läsa: ${e.message}`); }
  }
  let rel;
  try { rel = await m.release(tagg); }
  catch (e) { return nej(`releasen ${tagg} gick inte att läsa: ${e.message}`); }
  if (!rel) return nej(`releasen ${tagg} finns inte`);
  if (rel.draft) return nej(`releasen ${tagg} är ett utkast`);
  const asset = (rel.assets ?? []).find((x) => x.name === namn);
  if (!asset) return nej(`releasen ${tagg} saknar ${namn}`);
  if (asset.state !== "uploaded" || !(asset.size > 0)) return nej(`${namn} i ${tagg} har status ${asset.state} och storlek ${asset.size}`);
  let svar;
  try { svar = await m.filSvar(fil); }
  catch (e) { return nej(`filen gick inte att hämta: ${e.message}`); }
  if (svar.status !== 206 || svar.total !== asset.size) return nej(`filen svarar ${svar.status} med storlek ${svar.total}, releasen säger ${asset.size}`);
  const digest = /^sha256:([0-9a-f]{64})$/i.exec(asset.digest ?? "")?.[1]?.toLowerCase() ?? null;
  const k = { ok: true, fil, tagg, namn, storlek: asset.size, digest, publicerad: Date.parse(rel.published_at) };
  k.kopior = hittaKopior(k, m);
  const svalj = path.join(m.rot, "_svalj-publicering", tagg, namn);
  if (!k.kopior.length && !arUtlagd(svalj, k)) return nej(`ingen lokal fil har releasens storlek ${asset.size}${digest ? " och sha256" : ""}`);
  return k;
}

function senasteAndring(p, gans) {
  const s = lst(p);
  if (!s || s.isSymbolicLink()) return 0;
  if (!s.isDirectory()) return s.mtimeMs;
  let max = s.mtimeMs;
  for (const n of fs.readdirSync(p)) {
    if (n === "node_modules" || n === ".git") continue;
    max = Math.max(max, senasteAndring(path.join(p, n), gans));
    if (max >= gans) break;
  }
  return max;
}

function jobbSomNamner(ord, m) {
  let jobb = [];
  try { jobb = JSON.parse(fs.readFileSync(m.jobbFil, "utf8")).jobb ?? []; }
  catch (e) { if (e.code !== "ENOENT") return `jobbkön gick inte att läsa: ${e.message}`; }
  for (const j of jobb) {
    if (j.status !== "ko" && j.status !== "kor") continue;
    if (normal(`${j.mapp} ${j.kommando} ${j.logg}`).includes(ord)) return `jobbet «${j.titel}» i kön rör ${ord}`;
  }
  return null;
}

function processSomNamner(ord, m) {
  let rader;
  try { rader = m.processer(); }
  catch (e) { return `processlistan gick inte att läsa: ${e.message}`; }
  const hit = rader.find((r) => normal(r).includes(ord));
  return hit ? `en process rör ${ord}: ${hit.slice(0, 160)}` : null;
}

// Arbetar något annat med filmen? Svar: skälet, eller null. Går det inte att veta, räknas det som att det gör det.
// Varje byggmapp prövas för sig: viete-nyrost kan bygga fast viete-och-chiffret är stilla.
export function aktiv(film, m, mappar = [projektVag(film, m)]) {
  for (const mapp of mappar) {
    const ord = normal(path.basename(mapp));
    const jobb = jobbSomNamner(ord, m);
    if (jobb) return jobb;
    const appen = path.join(m.rot, ".las", "appen");
    if (enDir(appen)) {
      for (const n of fs.readdirSync(appen)) {
        let text = n;
        try { text += fs.readFileSync(path.join(appen, n), "utf8"); } catch { /* låset släpptes */ }
        if (normal(text).includes(ord)) return `.las/appen är taget för ${ord}`;
      }
    }
    const proc = processSomNamner(ord, m);
    if (proc) return proc;
    const gans = m.nu() - STILLA_PROJEKT;
    const senast = senasteAndring(mapp, gans);
    if (senast >= gans) return `filer i ${path.basename(mapp)} har ändrats de senaste 15 minuterna`;
  }
  return null;
}

const gitK = (k, ...a) => spawnSync("git", ["--no-optional-locks", "-C", k, ...a], { encoding: "utf8", timeout: 120_000, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
const raderOf = (r) => (r.stdout ?? "").split("\n").map((s) => s.trimEnd()).filter(Boolean);

// Får klonen tas bort? Svar: { ok } eller { ok: false, skal }. Ändringar som inte är pushade gör att den står kvar.
export function klonLage(klon, m) {
  const nam = path.basename(klon);
  if (!nam.startsWith("vt-") || normal(path.dirname(path.resolve(klon))) !== normal(path.resolve(m.rot))) return nej(`${klon} är ingen vt-klon direkt under ${m.rot}`);
  if (!lst(klon)) return { ok: false, borta: true, skal: "klonen finns inte längre" };
  if (!enDir(klon)) return nej("klonen är en länk eller junction");
  if (skyddad(klon, rorsInte(m))) return nej("klonen står i rors-inte.txt");
  const gitdir = path.join(klon, ".git");
  if (!enDir(gitdir)) return nej("klonen har ingen egen .git-mapp");
  const url = gitK(klon, "remote", "get-url", "origin");
  if (url.status !== 0 || !/matematikvideor(\.git)?\s*$/.test(url.stdout ?? "")) return nej("origin är inte videotekets repo");
  const pagar = ["rebase-merge", "rebase-apply", "MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD"].find((n) => lst(path.join(gitdir, n)));
  if (pagar) return nej(`${pagar} finns: en rebase eller merge pågår`);
  const status = gitK(klon, "status", "--porcelain", "--ignored");
  if (status.status !== 0) return nej(`git status föll: ${(status.stderr ?? "").trim().slice(0, 160)}`);
  const rader = raderOf(status);
  const andrat = rader.filter((r) => !r.startsWith("!! "));
  if (andrat.length) return nej(`ändringar som inte är committade: ${andrat.slice(0, 5).join(", ")}`);
  const ignorerat = rader.map((r) => r.slice(3).replace(/^"|"$/g, "")).filter((r) => !OFARLIGT.test(r));
  if (ignorerat.length) return nej(`ignorerade filer som kan vara egna: ${ignorerat.slice(0, 5).join(", ")}`);
  if (raderOf(gitK(klon, "stash", "list")).length) return nej("git stash har innehåll");
  if (raderOf(gitK(klon, "worktree", "list", "--porcelain")).filter((r) => r.startsWith("worktree ")).length > 1) return nej("klonen har en worktree");
  const fetch = gitK(klon, "fetch", "-q", "origin");
  if (fetch.status !== 0) return nej(`git fetch föll: ${(fetch.stderr ?? "").trim().slice(0, 160)}`);
  const opushat = raderOf(gitK(klon, "log", "--oneline", "--branches", "--not", "--remotes=origin"));
  if (opushat.length) return nej(`opushade commits: ${opushat.slice(0, 5).join(", ")}`);
  if (gitK(klon, "merge-base", "--is-ancestor", "HEAD", "origin/main").status !== 0) return nej("HEAD finns inte på origin/main");
  const ord = normal(nam);
  const jobb = jobbSomNamner(ord, m) ?? processSomNamner(ord, m);
  if (jobb) return nej(jobb);
  const rord = ["index", "HEAD", "ORIG_HEAD", "COMMIT_EDITMSG", path.join("logs", "HEAD"), path.join("refs", "heads", "main")];
  const senast = Math.max(0, ...rord.map((n) => lst(path.join(gitdir, n))?.mtimeMs ?? 0));
  if (m.nu() - senast < STILLA_KLON) return nej("klonen har använts de senaste 2 timmarna");
  return { ok: true };
}

// Bytet av namn först: Windows nekar det när en process står i mappen eller har en fil öppen, och då är klonen orörd.
export function taBortKlon(klon, m) {
  const byte = storlek(klon);
  const papper = path.join(m.mapp, "borttag");
  fs.mkdirSync(papper, { recursive: true });
  const ny = path.join(papper, `${path.basename(klon)}-${m.nu()}`);
  fs.renameSync(klon, ny);
  radera(ny);
  return byte;
}

// ─── Kön och loggen ───────────────────────────────────────────────────────────────────────────────────────

const koFil = (m) => path.join(m.mapp, "ko.json");

export function logga(m, id, text) {
  fs.mkdirSync(m.mapp, { recursive: true });
  const t = new Date(m.nu()).toLocaleString("sv-SE");
  fs.appendFileSync(path.join(m.mapp, "stadning.log"), `${t}  ${id}  ${text}\n`);
}

const lasKo = (m) => { try { return JSON.parse(fs.readFileSync(koFil(m), "utf8")); } catch { return { senast: null, filmer: [] }; } };
function skrivKo(m, ko) {
  const tmp = `${koFil(m)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(ko, null, 2));
  fs.renameSync(tmp, koFil(m));
}

// Alla ändringar i kön går genom låset. Mappen skapas atomiskt, och ett lås äldre än en minut är kvarlämnat.
function medKo(m, fn) {
  fs.mkdirSync(m.mapp, { recursive: true });
  const las = path.join(m.mapp, "ko.las");
  const slut = Date.now() + 30_000;
  for (;;) {
    try { fs.mkdirSync(las); break; }
    catch (e) {
      if (e.code !== "EEXIST") throw e;
      if (Date.now() - (lst(las)?.mtimeMs ?? Date.now()) > MINUT) { try { fs.rmdirSync(las); } catch { /* någon annan hann */ } continue; }
      if (Date.now() > slut) throw new Error("låset på kön släpptes inte");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
  try {
    const ko = lasKo(m);
    const svar = fn(ko);
    skrivKo(m, ko);
    return svar;
  } finally { fs.rmdirSync(las); }
}

function visaFil(klon, sha, fil) {
  const r = gitK(klon, "show", `${sha}:${fil}`);
  if (r.status !== 0) throw new Error(`git show ${sha}:${fil} föll`);
  return JSON.parse(r.stdout);
}

// Filmerna som fått en ny fil mellan två commits. Övriga pushar (sidan, verktygen) ger en tom lista.
export function filmerMellan(klon, fore, efter) {
  const gamla = new Map(visaFil(klon, fore, "public/videor.json").videor.map((v) => [v.id, v.fil]));
  const register = new Map(visaFil(klon, efter, "register.json").map((v) => [v.id, v.projekt]));
  const filmer = [];
  for (const v of visaFil(klon, efter, "public/videor.json").videor) {
    if (!v.fil || gamla.get(v.id) === v.fil) continue;
    const rel = String(register.get(v.id) ?? "");
    const projekt = rel.replace(/^\.\.\//, "");
    filmer.push({ id: v.id, projekt: /^[\w.-]+$/.test(projekt) && !/^(vt-|_|\.)/.test(projekt) ? projekt : null });
  }
  return filmer;
}

// Lägger push-ens filmer i kön. Pushar som gått förbi hooken fångas av senast, men deras kloner är okända och står kvar.
export function anmal(klon, fore, efter, m) {
  const egna = filmerMellan(klon, fore, efter);
  return medKo(m, (ko) => {
    let alla = egna;
    if (ko.senast && ko.senast !== fore && gitK(klon, "merge-base", "--is-ancestor", ko.senast, efter).status === 0) {
      try { alla = filmerMellan(klon, ko.senast, efter); } catch { /* commiten saknas här, ta bara de egna */ }
    }
    const nyId = new Set(egna.map((f) => f.id));
    for (const f of alla) {
      if (!f.projekt) { logga(m, f.id, "filmen har inget projekt i register.json, inget rörs"); continue; }
      let post = ko.filmer.find((x) => x.id === f.id);
      if (!post) ko.filmer.push(post = { id: f.id, projekt: f.projekt, kloner: [], anmald: m.nu(), skal: null });
      post.anmald = m.nu();
      post.filmKlar = false;
      post.nasta = 0;
      if (nyId.has(f.id) && !post.kloner.includes(klon)) post.kloner.push(klon);
      logga(m, f.id, `anmäld efter push ${String(efter).slice(0, 7)} från ${path.basename(klon)}`);
    }
    if (!ko.senast || gitK(klon, "merge-base", "--is-ancestor", ko.senast, efter).status === 0) ko.senast = efter;
    return alla.length;
  });
}

// ─── Ett varv för en film ─────────────────────────────────────────────────────────────────────────────────

// Tar bort planens poster, eller stannar och skriver frågan i stannade.txt. Svar: { summa } eller { stannade }.
// Med ja (kommandot skarp --ja, efter Rickards ja) gäller inte taket, men allt ska ändå ligga i en cache.
export function stada(film, k, m, { ja = false } = {}) {
  const plan = planera(film, k, m);
  const stopp = granskaPlan(plan, plan.mappar, ja ? Infinity : (m.tak ?? TAK));
  if (stopp) {
    const summa = plan.poster.reduce((s, p) => s + p.byte, 0);
    logga(m, film.id, `STANNADE, INGET BORTTAGET: ${stopp}. Visa planen med «node verktyg/stada-publicering.mjs torr ${film.id}», och efter Rickards ja: «node verktyg/stada-publicering.mjs skarp ${film.id} --ja»`);
    fs.appendFileSync(path.join(m.mapp, "stannade.txt"), `${new Date(m.nu()).toLocaleString("sv-SE")}  ${film.id}  ${k.tagg}  ${gb(summa)}  ${stopp}\n`);
    return { stannade: stopp };
  }
  let summa = 0;
  for (const p of plan.poster) {
    try {
      radera(p.sokvag);
      summa += p.byte;
      logga(m, film.id, `tog bort ${path.relative(m.rot, p.sokvag).replace(/\\/g, "/")} (${gb(p.byte)})`);
    } catch (e) { logga(m, film.id, `kunde inte ta bort ${p.sokvag}: ${e.message}`); }
  }
  for (const t of plan.kvar) logga(m, film.id, t);
  logga(m, film.id, `klart för ${k.tagg}: ${gb(summa)} borttaget ur ${plan.mappar.map((d) => path.basename(d)).join(", ") || "inga byggmappar"}, assets/export orört`);
  return { summa };
}

// Svar: en ändring av filmens post. tas bort tar posten ur kön, skal och nasta säger varför den väntar.
export async function behandla(film, m) {
  const alder = m.nu() - film.anmald;
  const vanta = (skal, om) => {
    if (skal !== film.skal) logga(m, film.id, `väntar: ${skal}`);
    return { skal, nasta: m.nu() + om };
  };
  const ge = { filmKlar: film.filmKlar, kloner: [...film.kloner] };
  if (!film.filmKlar) {
    const k = await kontrollera(film, m);
    if (!k.ok) {
      if (alder > GE_UPP_KONTROLL) { logga(m, film.id, `INGET BORTTAGET, kontrollen gick aldrig igenom: ${k.skal}`); return { bort: true }; }
      return { ...ge, ...vanta(k.skal, MINUT) };
    }
    const a = aktiv(film, m, byggMappar(film, k, m));
    if (a) {
      if (alder > GE_UPP_VANTAN) { logga(m, film.id, `INGET BORTTAGET efter ett dygn: ${a}`); return { bort: true }; }
      return { ...ge, ...vanta(a, 5 * MINUT) };
    }
    stada(film, k, m);
    ge.filmKlar = true;
  }
  const kvarKloner = [];
  const skal = [];
  for (const klon of ge.kloner) {
    if (m.klonDelas?.(klon, film.id)) { kvarKloner.push(klon); skal.push(`${path.basename(klon)} väntar på en annan film`); continue; }
    const l = klonLage(klon, m);
    if (l.borta) continue;
    if (!l.ok) {
      if (alder > GE_UPP_VANTAN) { logga(m, film.id, `klonen ${path.basename(klon)} står kvar: ${l.skal}`); continue; }
      kvarKloner.push(klon);
      skal.push(`${path.basename(klon)}: ${l.skal}`);
      continue;
    }
    try {
      const byte = taBortKlon(klon, m);
      logga(m, film.id, `tog bort klonen ${path.basename(klon)} (${gb(byte)})`);
    } catch (e) {
      if (alder > GE_UPP_VANTAN) { logga(m, film.id, `klonen ${path.basename(klon)} står kvar: ${e.message}`); continue; }
      kvarKloner.push(klon);
      skal.push(`${path.basename(klon)} används: ${e.code ?? e.message}`);
    }
  }
  if (!kvarKloner.length) return { bort: true };
  return { filmKlar: true, kloner: kvarKloner, ...vanta(skal.join("; "), 10 * MINUT) };
}

// Bara en process arbetar av kön. Filen med pid rörs varje varv, och är den äldre än 15 minuter är processen borta.
function tagSopare(m) {
  const fil = path.join(m.mapp, "sopare.pid");
  fs.mkdirSync(m.mapp, { recursive: true });
  for (let i = 0; i < 2; i++) {
    try { fs.writeFileSync(fil, String(process.pid), { flag: "wx" }); return fil; }
    catch (e) {
      if (e.code !== "EEXIST") throw e;
      let lever = false;
      try { process.kill(+fs.readFileSync(fil, "utf8"), 0); lever = Date.now() - lst(fil).mtimeMs < 15 * MINUT; } catch { /* processen finns inte */ }
      if (lever) return null;
      try { fs.unlinkSync(fil); } catch { /* någon annan hann */ }
    }
  }
  return null;
}

export async function sopa(m, { vila = MINUT } = {}) {
  const fil = tagSopare(m);
  if (!fil) return false;
  try {
    for (;;) {
      const lista = medKo(m, (ko) => ko.filmer);
      if (!lista.length) return true;
      for (const film of lista) {
        if ((film.nasta ?? 0) > m.nu()) continue;
        const delas = (klon, id) => lista.some((f) => f.id !== id && !f.filmKlar && f.kloner.includes(klon));
        const svar = await behandla(film, { ...m, klonDelas: delas });
        medKo(m, (ko) => {
          const i = ko.filmer.findIndex((f) => f.id === film.id);
          if (i < 0) return;
          const nu = ko.filmer[i];
          // Publicerades filmen igen under varvet börjar den om.
          if (nu.anmald !== film.anmald) { nu.kloner = [...new Set([...(svar.kloner ?? []), ...nu.kloner])]; return; }
          if (svar.bort) ko.filmer.splice(i, 1);
          else Object.assign(nu, svar);
        });
      }
      const nu = new Date();
      fs.utimesSync(fil, nu, nu);
      if (vila) await new Promise((r) => setTimeout(r, vila));
    }
  } finally {
    try { fs.unlinkSync(fil); } catch { /* redan borta */ }
  }
}

// ─── Den riktiga omgivningen ──────────────────────────────────────────────────────────────────────────────

function gh(...a) {
  const r = spawnSync("gh", a, { encoding: "utf8", timeout: 120_000, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  return { kod: r.status, ut: r.stdout ?? "", fel: r.stderr ?? "" };
}

export function verkligMiljo(rot = ROT) {
  return {
    rot,
    mapp: path.join(rot, "_stadning"),
    jobbFil: path.join(process.env.LOCALAPPDATA ?? "C:/Users/bolun/AppData/Local", "Dirigent", "jobb.json"),
    live: LIVE,
    nu: () => Date.now(),
    videorOrigin() {
      const r = gh("api", "-H", "Accept: application/vnd.github.raw+json", `repos/${REPO}/contents/public/videor.json?ref=main`);
      if (r.kod !== 0) throw new Error(r.fel.trim().slice(0, 200));
      return JSON.parse(r.ut).videor;
    },
    registerOrigin() {
      const r = gh("api", "-H", "Accept: application/vnd.github.raw+json", `repos/${REPO}/contents/register.json?ref=main`);
      if (r.kod !== 0) throw new Error(r.fel.trim().slice(0, 200));
      return JSON.parse(r.ut);
    },
    async videorLive(url) {
      const s = await fetch(`${url}?t=${Date.now()}`, { cache: "no-store", signal: AbortSignal.timeout(60_000) });
      if (!s.ok) throw new Error(`svarade ${s.status}`);
      return (await s.json()).videor;
    },
    release(tagg) {
      const r = gh("api", `repos/${REPO}/releases/tags/${tagg}`);
      if (r.kod !== 0) { if (/HTTP 404/.test(r.fel)) return null; throw new Error(r.fel.trim().slice(0, 200)); }
      return JSON.parse(r.ut);
    },
    async filSvar(url) {
      const s = await fetch(url, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(60_000) });
      await s.body?.cancel();
      return { status: s.status, total: +(s.headers.get("content-range") ?? "").split("/")[1] };
    },
    processer() {
      const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { \"$($_.ProcessId)`t$($_.CommandLine)\" }"], { encoding: "utf8", timeout: 60_000, maxBuffer: 64 * 1024 * 1024, windowsHide: true });
      if (r.status !== 0) throw new Error((r.stderr ?? "").trim().slice(0, 200) || "powershell föll");
      return r.stdout.split("\n").map((s) => s.trim()).filter(Boolean)
        .filter((s) => !s.startsWith(`${process.pid}\t`) && !s.includes("stada-publicering.mjs"));
    },
  };
}

// Filmens projekt ur register.json på main, som anmälan gör. Svar: { id, projekt } eller null.
async function filmPost(id, m) {
  const post = (await m.videorOrigin()).find((v) => v.id === id);
  if (!post) { console.log(`${id} finns inte i videor.json på main`); return null; }
  const projekt = String((await m.registerOrigin()).find((v) => v.id === id)?.projekt ?? "").replace(/^\.\.\//, "");
  if (!/^[\w.-]+$/.test(projekt) || /^(vt-|_|\.)/.test(projekt)) { console.log(`${id} har inget projekt i register.json`); return null; }
  return { id, projekt };
}

async function torr(id, klon, m) {
  const film = await filmPost(id, m);
  if (!film) return;
  const k = await kontrollera(film, m);
  console.log(`Kontrollen: ${k.ok ? `godkänd, ${k.tagg}, ${k.namn}, ${gb(k.storlek)}${k.digest ? ", sha256 stämmer" : ""}` : `UNDERKÄND: ${k.skal}. Inget skulle tas bort.`}`);
  if (!k.ok) return;
  console.log(`Den utlagda filen finns i: ${k.kopior.map((x) => `${path.basename(x.mapp)}/cache/${x.release}`).join(", ") || "bara _svalj-publicering"}`);
  const plan = planera(film, k, m);
  console.log(`Byggmappar: ${plan.mappar.map((d) => path.basename(d)).join(", ")}`);
  console.log(`Annat arbete: ${aktiv(film, m, plan.mappar) ?? "inget"}`);
  let summa = 0;
  for (const p of plan.poster) { summa += p.byte; console.log(`tas bort  ${gb(p.byte).padStart(9)}  ${path.relative(m.rot, p.sokvag).replace(/\\/g, "/")}`); }
  for (const t of plan.kvar) console.log(`kvar      ${t}`);
  const per = {};
  for (const p of plan.poster) per[p.sort] = (per[p.sort] ?? 0) + p.byte;
  console.log(`Summa: ${gb(summa)} (${Object.entries(per).map(([s, b]) => `${s} ${gb(b)}`).join(", ") || "inget"}). assets/export rörs inte.`);
  const stopp = granskaPlan(plan, plan.mappar, m.tak ?? TAK);
  console.log(stopp ? `Skarpt skulle steget STANNA: ${stopp}.` : "Skarpt skulle steget ta bort det som står ovan.");
  if (klon) {
    const l = klonLage(klon, m);
    console.log(`Klonen ${path.basename(klon)}: ${l.ok ? `skulle tas bort (${gb(storlek(klon))})` : `står kvar: ${l.skal}`}`);
  }
}

// ─── Provet ───────────────────────────────────────────────────────────────────────────────────────────────

async function prov() {
  const bas = fs.mkdtempSync(path.join(os.tmpdir(), "stada-prov-"));
  let fel = 0;
  const kolla = (namn, ok) => { console.log(`${ok ? "rätt" : "FEL "}  ${namn}`); if (!ok) fel++; };
  const TAGG = "film-a-v12";
  const FIL = `https://github.com/rw222ix-eng/matematikvideor/releases/download/${TAGG}/film-a-1080p.mp4`;
  const STORLEK = 1000;
  const skriv = (p, byte = 10, tid = null) => {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, Buffer.alloc(byte));
    if (tid) fs.utimesSync(p, tid / 1000, tid / 1000);
  };
  // Allt i projektet är gammalt, utom det ett fall ändrar själv.
  const aldra = (p, t) => {
    const s = lst(p);
    if (s.isSymbolicLink()) return;
    if (s.isDirectory()) for (const n of fs.readdirSync(p)) aldra(path.join(p, n), t);
    fs.utimesSync(p, t / 1000, t / 1000);
  };
  const dag = 24 * TIMME;
  const nu0 = Date.now();
  let nr = 0;
  const nyMiljo = () => {
    const rot = path.join(bas, `rot${++nr}`);
    fs.mkdirSync(rot, { recursive: true });
    const proj = path.join(rot, "film-a");
    const exp = path.join(proj, "assets", "export");
    const cache = path.join(proj, "cache");
    skriv(path.join(exp, "film-a-1080p.mp4"), 500);
    skriv(path.join(exp, "film-a-1080p-klipp.mp4"), 400);
    skriv(path.join(exp, "utgar-111-film-a-1080p.mp4"), 300);
    skriv(path.join(exp, "utgar-222-film-a-1080p.mp4"), 301);
    skriv(path.join(cache, "release-v5", "film-a-1080p.mp4"), 100);
    skriv(path.join(cache, "release-v11", "film-a-1080p.mp4"), 110);
    skriv(path.join(cache, "release-v12-fore", "film-a-1080p.mp4"), 120);
    skriv(path.join(cache, "release-v12", "film-a-1080p.mp4"), STORLEK);
    skriv(path.join(cache, "release-o5", "film-a-1080p.mp4"), 50);
    skriv(path.join(cache, "release-v11-krock.log"), 5);
    skriv(path.join(cache, "rost", "tal-1.mp3"), 70);
    skriv(path.join(cache, "topaz", "klipp.mp4"), 80);
    skriv(path.join(cache, "ingang", "slutbild.png"), 90);
    skriv(path.join(proj, "assets", "tal.mp3"), 60);
    aldra(proj, nu0 - dag);
    aldra(path.join(cache, "release-v5"), nu0 - 9 * dag);
    aldra(path.join(cache, "release-v11"), nu0 - 8 * dag);
    aldra(path.join(cache, "release-v12-fore"), nu0 - 7 * dag);
    aldra(path.join(cache, "release-v12"), nu0 - 6 * dag);
    const m = {
      rot,
      mapp: path.join(rot, "_stadning"),
      jobbFil: path.join(rot, "jobb.json"),
      live: ["https://vercel.test/videor.json", "https://pages.test/videor.json"],
      tid: nu0,
      nu() { return this.tid; },
      videorOrigin: () => [{ id: "film-a", fil: FIL }],
      videorLive: () => [{ id: "film-a", fil: FIL }],
      release: () => ({ draft: false, published_at: new Date(nu0 - TIMME).toISOString(), assets: [{ name: "film-a-1080p.mp4", state: "uploaded", size: STORLEK }] }),
      filSvar: () => ({ status: 206, total: STORLEK }),
      processer: () => [],
    };
    m.nu = m.nu.bind(m);
    return { m, rot, proj, exp, cache, film: { id: "film-a", projekt: "film-a", kloner: [], anmald: nu0, skal: null } };
  };
  const finns = (p) => !!lst(p);
  const logg = (m) => { try { return fs.readFileSync(path.join(m.mapp, "stadning.log"), "utf8"); } catch { return ""; } };
  const inget = ({ exp, cache }) =>
    finns(path.join(exp, "utgar-111-film-a-1080p.mp4")) && finns(path.join(exp, "utgar-222-film-a-1080p.mp4")) &&
    finns(path.join(cache, "release-v5")) && finns(path.join(cache, "release-v11")) && finns(path.join(cache, "release-v12-fore"));
  const junction = (lank, mal) => execFileSync("cmd", ["/c", "mklink", "/J", path.resolve(lank), path.resolve(mal)], { stdio: "ignore", windowsHide: true });

  // Tempo-repo med riktig git. origin heter som repot, annars står klonen kvar.
  const g = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const nyKlon = (rot, namn = "vt-a") => {
    const bar = path.join(rot, "origin", "matematikvideor.git");
    if (!finns(bar)) {
      fs.mkdirSync(bar, { recursive: true });
      g(bar, "init", "-q", "--bare", "-b", "main");
    }
    const k = path.join(rot, namn);
    g(rot, "clone", "-q", bar, k);
    g(k, "config", "user.name", "p");
    g(k, "config", "user.email", "p@p");
    g(k, "config", "core.autocrlf", "false");
    return k;
  };
  const satsa = (k, videor, register = [{ id: "film-a", projekt: "../film-a" }]) => {
    fs.mkdirSync(path.join(k, "public"), { recursive: true });
    fs.writeFileSync(path.join(k, "public", "videor.json"), JSON.stringify({ videor }));
    fs.writeFileSync(path.join(k, "register.json"), JSON.stringify(register));
    fs.writeFileSync(path.join(k, ".gitignore"), "__pycache__/\nverktyg/.cache/\n.env*\n");
    g(k, "add", "-A");
    g(k, "commit", "-qm", "prov");
    return g(k, "rev-parse", "HEAD").trim();
  };
  const renKlon = (e, namn) => {
    const k = nyKlon(e.rot, namn);
    if (!g(k, "ls-remote", "origin", "main").trim()) { satsa(k, [{ id: "film-a", fil: FIL }]); g(k, "push", "-q", "origin", "main"); }
    else g(k, "pull", "-q", "--ff-only", "origin", "main");
    e.m.tid = nu0 + 3 * TIMME;
    return k;
  };

  try {
    // 1. Rätt filer försvinner, och assets/export rörs inte (Rickard 2026-12-10).
    {
      const e = nyMiljo();
      const r = await behandla(e.film, e.m);
      const { exp, cache, proj } = e;
      kolla("utgar-filerna och mellanstegen i assets/export står kvar", finns(path.join(exp, "utgar-111-film-a-1080p.mp4")) && finns(path.join(exp, "utgar-222-film-a-1080p.mp4")) && finns(path.join(exp, "film-a-1080p-klipp.mp4")));
      kolla("slutfilen står kvar", lst(path.join(exp, "film-a-1080p.mp4"))?.size === 500);
      kolla("äldre release-mappar är borta", !finns(path.join(cache, "release-v5")) && !finns(path.join(cache, "release-v11")) && !finns(path.join(cache, "release-v12-fore")));
      kolla("mappen med den utlagda filen står kvar", finns(path.join(cache, "release-v12", "film-a-1080p.mp4")));
      kolla("den nyaste mappen och release-loggar står kvar", finns(path.join(cache, "release-o5")) && finns(path.join(cache, "release-v11-krock.log")));
      kolla("röst, Topaz och ingång står kvar", finns(path.join(cache, "rost", "tal-1.mp3")) && finns(path.join(cache, "topaz", "klipp.mp4")) && finns(path.join(cache, "ingang", "slutbild.png")) && finns(path.join(proj, "assets", "tal.mp3")));
      kolla("posten lämnar kön", r.bort === true);
      const l = logg(e.m);
      kolla("loggen säger vad som togs bort och hur mycket", /tog bort film-a\/cache\/release-v5 \(0,00 GB\)/.test(l) && /klart för film-a-v12/.test(l) && !/tog bort film-a\/assets/.test(l));
    }
    // 1b. Arbetskopian: bygget lade releasen i film-a-nyrost under ett VER som inte liknar taggen.
    {
      const e = nyMiljo();
      const ny = path.join(e.rot, "film-a-nyrost");
      const nc = path.join(ny, "cache");
      skriv(path.join(nc, "release-dann1", "film-a-nyrost-1080p.mp4"), 300);
      skriv(path.join(nc, "release-hb1", "film-a-nyrost-1080p.mp4"), STORLEK);
      skriv(path.join(nc, "release-strk1", "film-a-nyrost-1080p.mp4"), 310);
      skriv(path.join(nc, "release-strk2", "film-a-nyrost-1080p.mp4"), 320);
      skriv(path.join(ny, "assets", "export", "film-a-nyrost-1080p-varvD.mp4"), 330);
      aldra(ny, nu0 - dag);
      aldra(path.join(nc, "release-dann1"), nu0 - 5 * dag);
      aldra(path.join(nc, "release-hb1"), nu0 - 4 * dag);
      aldra(path.join(nc, "release-strk1"), nu0 - 3 * dag);
      // strk2 byggdes efter utläggningen och är nyast: den står kvar, strk1 och dann1 går.
      aldra(path.join(nc, "release-strk2"), nu0 - 30 * MINUT);
      // Den utlagda finns bara i arbetskopian: originalets v12 har en annan fil.
      fs.writeFileSync(path.join(e.cache, "release-v12", "film-a-1080p.mp4"), Buffer.alloc(120));
      aldra(path.join(e.cache, "release-v12"), nu0 - 6 * dag);
      const k = await kontrollera(e.film, e.m);
      kolla("kontrollen hittar kopian i arbetskopian", k.ok && k.kopior.length === 1 && k.kopior[0].release === "release-hb1");
      e.m.tid = nu0 + 16 * MINUT;
      await behandla(e.film, e.m);
      kolla("arbetskopian: äldre bort, den utlagda och den efter utläggningen kvar", !finns(path.join(nc, "release-dann1")) && !finns(path.join(nc, "release-strk1")) && finns(path.join(nc, "release-hb1")) && finns(path.join(nc, "release-strk2")));
      kolla("arbetskopians assets/export orörd", finns(path.join(ny, "assets", "export", "film-a-nyrost-1080p-varvD.mp4")));
      kolla("originalet städas också: filmens nyaste ligger i arbetskopian, så alla originalets gamla går", !finns(path.join(e.cache, "release-v5")) && !finns(path.join(e.cache, "release-o5")) && !finns(path.join(e.cache, "release-v12")) && finns(path.join(e.cache, "release-v11-krock.log")));
    }
    // 1c. sha256: en fil med rätt storlek men annat innehåll är inte den utlagda.
    {
      const e = nyMiljo();
      const fil = path.join(e.cache, "release-v12", "film-a-1080p.mp4");
      const ratt = sha256(fil);
      fs.writeFileSync(fil, Buffer.alloc(STORLEK, 1));
      aldra(path.join(e.cache, "release-v12"), nu0 - 6 * dag);
      e.m.release = () => ({ draft: false, published_at: new Date(nu0 - TIMME).toISOString(), assets: [{ name: "film-a-1080p.mp4", state: "uploaded", size: STORLEK, digest: `sha256:${ratt}` }] });
      const r = await behandla(e.film, e.m);
      kolla("fel sha256: kontrollen underkänd, inget borttaget", inget(e) && !r.bort && /sha256/.test(r.skal));
      fs.writeFileSync(fil, Buffer.alloc(STORLEK));
      aldra(path.join(e.cache, "release-v12"), nu0 - 6 * dag);
      const r2 = await behandla(e.film, e.m);
      kolla("rätt sha256: städas", r2.bort === true && !inget(e) && finns(fil));
    }
    // 1d. Reservkopior med «fore» i namnet.
    {
      const e = nyMiljo();
      const c = (r) => path.join(e.cache, ...r.split("/"));
      const bort = ["laga/fore-2026-12-04T07-58-16-082Z", "laga/fore-slutfragan", "klippmeningar/fore-2026-12-03T23-58-38-841Z", "varv/ut.fore-omg34", "figurlagen-omg3/lager-fore", "laga/gamla-fore932", "historieliv/fore"];
      const kvar = ["varvD/ram-fore", "klipp/gransk-fore-topaz", "klipp/blak-fore-dintur", "ingang/veo-fore", "delbygge/x-fore", "laga/forest", "laga/fore-ny"];
      for (const r of [...bort, ...kvar]) skriv(path.join(c(r), "tal.mp3"), 40);
      skriv(path.join(e.cache, "tal-fore-svalj.mp3"), 40);
      skriv(path.join(e.cache, "berattelse.tsx.fore-takt"), 40);
      aldra(e.proj, nu0 - dag);
      aldra(c("laga/fore-ny"), nu0 - 10 * MINUT);
      e.m.tid = nu0 + 16 * MINUT;
      await behandla(e.film, e.m);
      kolla("reservkopiorna är borta", bort.every((r) => !finns(c(r))));
      kolla("klipp, ingang, varvD, delbygge, andra namn och nyare reservkopior står kvar", kvar.every((r) => finns(c(r))));
      kolla("reservkopior som är filer står kvar", finns(path.join(e.cache, "tal-fore-svalj.mp3")) && finns(path.join(e.cache, "berattelse.tsx.fore-takt")));
      kolla("loggen säger att den nyare står kvar", /laga\/fore-ny är ändrad efter utläggningen/.test(logg(e.m)));
    }
    // 1e. Taket och sökvägar utanför cachen: stannar, inget borttaget, frågan i stannade.txt.
    {
      const e = nyMiljo();
      e.m.tak = 100;
      const r = await behandla(e.film, e.m);
      kolla("över taket: inget borttaget, posten lämnar kön", inget(e) && r.bort === true && /STANNADE, INGET BORTTAGET: planen tar/.test(logg(e.m)));
      kolla("över taket: frågan står i stannade.txt", /film-a\s+film-a-v12/.test(fs.readFileSync(path.join(e.m.mapp, "stannade.txt"), "utf8")));
      const k = await kontrollera(e.film, e.m);
      const ja = stada(e.film, k, e.m, { ja: true });
      kolla("efter ja tas det bort trots taket", !ja.stannade && !inget(e));
      const plan = { poster: [{ sokvag: path.join(e.proj, "assets", "export", "utgar-111-film-a-1080p.mp4"), byte: 1 }] };
      kolla("en sökväg utanför cachen stannar planen, också med ja", /utanför byggmapparnas cache/.test(granskaPlan(plan, [e.proj], Infinity) ?? ""));
      kolla("en sökväg i en annan mapps cache stannar planen", /utanför/.test(granskaPlan({ poster: [{ sokvag: path.join(e.rot, "annan", "cache", "release-v1"), byte: 1 }] }, [e.proj]) ?? ""));
      kolla("planen i cachen under taket går igenom", granskaPlan({ poster: [{ sokvag: path.join(e.cache, "release-v5"), byte: 1 }] }, [e.proj]) === null);
    }
    // 2. Valet av release-mappar.
    {
      const mapp = (namn, d) => ({ namn, mtimeMs: d });
      const v = valjReleaseMappar([mapp("release-v5", 1), mapp("release-hb1", 5), mapp("release-v13", 9), mapp("release-v14", 8), mapp("release", 1)], new Set(["release-hb1"]), 10);
      kolla("utlagd och nyast står kvar, resten bort", v.bort.sort().join() === "release,release-v14,release-v5" && v.kvar.map((x) => x[0]).sort().join() === "release-hb1,release-v13");
      const v2 = valjReleaseMappar([mapp("release-v1", 1), mapp("release-v2", 20), mapp("release-v3", 30)], new Set(), 10);
      kolla("utan utlagd kopia här: nyast och nyare än utläggningen står kvar", v2.bort.join() === "release-v1" && v2.kvar.length === 2);
      kolla("okänd utläggningstid: inget tas bort", valjReleaseMappar([mapp("release-v1", 1), mapp("release-v2", 2)], new Set(), NaN).bort.length === 0);
      kolla("namnen på reservkopior", arForeNamn("fore-2026") && arForeNamn("ut.fore-omg34") && arForeNamn("gamla-fore932") && arForeNamn("ram-fore") && !arForeNamn("forest") && !arForeNamn("before") && !arForeNamn("foreskrift"));
    }
    // 3. Fallerar kontrollen tas inget bort.
    const fallera = [
      ["releasen finns inte", (m) => { m.release = () => null; }],
      ["releasen är ett utkast", (m) => { m.release = () => ({ draft: true, assets: [] }); }],
      ["filen saknas i releasen", (m) => { m.release = () => ({ draft: false, assets: [] }); }],
      ["filen är inte färdig", (m) => { m.release = () => ({ draft: false, assets: [{ name: "film-a-1080p.mp4", state: "starter", size: STORLEK }] }); }],
      ["releasen har fel storlek mot den lokala filen", (m) => { m.release = () => ({ draft: false, published_at: new Date(nu0).toISOString(), assets: [{ name: "film-a-1080p.mp4", state: "uploaded", size: 999 }] }); m.filSvar = () => ({ status: 206, total: 999 }); }],
      ["adressen svarar med fel storlek", (m) => { m.filSvar = () => ({ status: 206, total: 7 }); }],
      ["adressen svarar 404", (m) => { m.filSvar = () => ({ status: 404 }); }],
      ["videor.json på main pekar fel", (m) => { m.videorOrigin = () => [{ id: "film-a", fil: FIL.replace("-v12", "-v11") }]; }],
      ["videor.json på main saknar filmen", (m) => { m.videorOrigin = () => []; }],
      ["main går inte att läsa", (m) => { m.videorOrigin = () => { throw new Error("nätet"); }; }],
      ["Vercel visar den gamla", (m) => { m.videorLive = (u) => (u.includes("vercel") ? [{ id: "film-a", fil: "gammal" }] : [{ id: "film-a", fil: FIL }]); }],
      ["Pages går inte att läsa", (m) => { m.videorLive = (u) => { if (u.includes("pages")) throw new Error("nere"); return [{ id: "film-a", fil: FIL }]; }; }],
    ];
    for (const [namn, andra] of fallera) {
      const e = nyMiljo();
      andra(e.m);
      const r = await behandla(e.film, e.m);
      kolla(`kontrollen fallerar, ${namn}: inget borttaget, väntar`, inget(e) && !r.bort && r.skal);
    }
    {
      const e = nyMiljo();
      fs.unlinkSync(path.join(e.cache, "release-v12", "film-a-1080p.mp4"));
      const r = await behandla(e.film, e.m);
      kolla("ingen lokal kopia av den utlagda filen: inget borttaget", inget(e) && !r.bort && /ingen lokal fil/.test(r.skal));
    }
    {
      const e = nyMiljo();
      e.m.release = () => null;
      const k = renKlon(e);
      e.film.kloner = [k];
      e.m.tid = nu0 + GE_UPP_KONTROLL + MINUT;
      const r = await behandla(e.film, e.m);
      kolla("kontrollen går aldrig igenom: ger upp, inget borttaget, klonen orörd", r.bort === true && inget(e) && finns(k) && /INGET BORTTAGET/.test(logg(e.m)));
    }
    // 4. En utgar-fil eller release-mapp med den publicerade filen.
    {
      const e = nyMiljo();
      skriv(path.join(e.exp, "utgar-333-film-a-1080p.mp4"), STORLEK);
      skriv(path.join(e.cache, "release-v9", "film-a-1080p.mp4"), STORLEK);
      aldra(e.proj, nu0 - dag);
      aldra(path.join(e.cache, "release-v9"), nu0 - 9 * dag);
      await behandla(e.film, e.m);
      kolla("den publicerade filens kopia står kvar under annat namn", finns(path.join(e.exp, "utgar-333-film-a-1080p.mp4")) && finns(path.join(e.cache, "release-v9")) && !finns(path.join(e.cache, "release-v5")));
    }
    // 5. Junctions följs aldrig.
    {
      const e = nyMiljo();
      const mal = path.join(e.rot, "viktigt");
      skriv(path.join(mal, "original.mp4"), 42);
      junction(path.join(e.cache, "release-v5", "lank"), mal);
      junction(path.join(e.cache, "release-v3"), mal);
      aldra(e.proj, nu0 - dag);
      aldra(path.join(e.cache, "release-v5"), nu0 - 9 * dag);
      aldra(path.join(e.cache, "release-v12"), nu0 - 6 * dag);
      kolla("Node ser junctionen som en länk", lst(path.join(e.cache, "release-v3")).isSymbolicLink());
      await behandla(e.film, e.m);
      kolla("junction i en borttagen mapp: mappen borta, målet orört", !finns(path.join(e.cache, "release-v5")) && lst(path.join(mal, "original.mp4"))?.size === 42);
      kolla("release-mapp som själv är en junction rörs inte", finns(path.join(e.cache, "release-v3")) && /release-v3 är en länk/.test(logg(e.m)));
    }
    {
      const e = nyMiljo();
      const mal = path.join(e.rot, "viktigt-export");
      skriv(path.join(mal, "utgar-1-original.mp4"), 42);
      skriv(path.join(mal, "film-a-1080p.mp4"), STORLEK);
      fs.renameSync(e.exp, path.join(e.proj, "assets", "export-riktig"));
      junction(e.exp, mal);
      aldra(e.proj, nu0 - dag);
      aldra(mal, nu0 - dag);
      await behandla(e.film, e.m);
      kolla("assets/export som junction: filerna i målet orörda", lst(path.join(mal, "utgar-1-original.mp4"))?.size === 42);
    }
    // 6. Filmen som ett annat jobb arbetar med.
    {
      const e = nyMiljo();
      fs.writeFileSync(e.m.jobbFil, JSON.stringify({ jobb: [{ titel: "Export", status: "kor", mapp: "E:\\Matematikvideos\\film-a", kommando: "node x", logg: "" }] }));
      const r = await behandla(e.film, e.m);
      kolla("jobb igång i kön: inget borttaget", inget(e) && /Export/.test(r.skal));
      fs.writeFileSync(e.m.jobbFil, JSON.stringify({ jobb: [{ titel: "Väntar", status: "ko", mapp: "E:/x", kommando: "python E:/Matematikvideos/film-a/filmiskt.py", logg: "" }] }));
      const r2 = await behandla(e.film, e.m);
      kolla("jobb väntar i kön: inget borttaget", inget(e) && /Väntar/.test(r2.skal));
      fs.writeFileSync(e.m.jobbFil, JSON.stringify({ jobb: [{ titel: "Klart", status: "klart", mapp: "E:/Matematikvideos/film-a", kommando: "x", logg: "" }] }));
      const r3 = await behandla(e.film, e.m);
      kolla("avslutat jobb stoppar inte", r3.bort === true && !inget(e));
    }
    {
      const e = nyMiljo();
      e.m.processer = () => ["ffmpeg -i E:/Matematikvideos/film-a/assets/export/x.mp4 y.mp4"];
      const r = await behandla(e.film, e.m);
      kolla("process igång: inget borttaget", inget(e) && /process rör/.test(r.skal));
    }
    {
      const e = nyMiljo();
      e.m.processer = () => { throw new Error("powershell föll"); };
      const r = await behandla(e.film, e.m);
      kolla("processlistan går inte att läsa: inget borttaget", inget(e) && !r.bort);
    }
    {
      const e = nyMiljo();
      skriv(path.join(e.rot, ".las", "appen", "vem.txt"), 0);
      fs.writeFileSync(path.join(e.rot, ".las", "appen", "vem.txt"), "E:/Matematikvideos/film-a export");
      const r = await behandla(e.film, e.m);
      kolla(".las/appen taget för filmen: inget borttaget", inget(e) && /appen/.test(r.skal));
    }
    {
      const e = nyMiljo();
      fs.writeFileSync(path.join(e.exp, "film-a-1080p-klipp.mp4"), "ny");
      const r = await behandla(e.film, e.m);
      kolla("fil ändrad nyss: inget borttaget", inget(e) && /15 minuterna/.test(r.skal));
      e.m.tid = nu0 + 16 * MINUT;
      const r2 = await behandla(e.film, e.m);
      kolla("när projektet är stilla igen städas det", r2.bort === true && !inget(e));
    }
    // 7. Klonen.
    {
      const e = nyMiljo();
      const k = renKlon(e);
      e.film.kloner = [k];
      const r = await behandla(e.film, e.m);
      kolla("ren, pushad klon utan arbete: borta", !finns(k) && r.bort === true && /tog bort klonen vt-a/.test(logg(e.m)));
      kolla("origin orörd", finns(path.join(e.rot, "origin", "matematikvideor.git", "HEAD")));
    }
    const klonFall = [
      ["ändrad fil", (k) => fs.appendFileSync(path.join(k, "register.json"), " ")],
      ["ospårad fil", (k) => fs.writeFileSync(path.join(k, "ny.txt"), "x")],
      ["ignorerad .env", (k) => fs.writeFileSync(path.join(k, ".env"), "x")],
      ["opushad commit", (k) => { fs.writeFileSync(path.join(k, "ny.txt"), "x"); g(k, "add", "-A"); g(k, "commit", "-qm", "opushad"); }],
      ["commit på en annan gren", (k) => { g(k, "checkout", "-qb", "sido"); fs.writeFileSync(path.join(k, "ny.txt"), "x"); g(k, "add", "-A"); g(k, "commit", "-qm", "sido"); g(k, "checkout", "-q", "main"); }],
      ["stash", (k) => { fs.appendFileSync(path.join(k, "register.json"), " "); g(k, "stash", "-q"); }],
    ];
    for (const [namn, gor] of klonFall) {
      const e = nyMiljo();
      const k = renKlon(e);
      gor(k);
      e.m.tid = Date.now() + 3 * TIMME;
      e.film.kloner = [k];
      e.film.anmald = e.m.tid;
      const r = await behandla(e.film, e.m);
      kolla(`klon med ${namn}: står kvar, skrivs i loggen`, finns(k) && !r.bort && /väntar: vt-a:/.test(logg(e.m)));
      kolla(`klon med ${namn}: filmens filer städades ändå`, !inget(e));
    }
    {
      const e = nyMiljo();
      const k = renKlon(e);
      fs.writeFileSync(path.join(k, "ny.txt"), "x");
      e.m.tid = Date.now() + GE_UPP_VANTAN + TIMME;
      e.film.kloner = [k];
      const r = await behandla(e.film, e.m);
      kolla("smutsig klon efter ett dygn: står kvar och loggas, kön töms", finns(k) && r.bort === true && /klonen vt-a står kvar/.test(logg(e.m)));
    }
    {
      const e = nyMiljo();
      const k = renKlon(e);
      e.m.tid = Date.now() + MINUT;
      e.film.kloner = [k];
      e.film.anmald = e.m.tid;
      const r = await behandla(e.film, e.m);
      kolla("klon använd nyss: står kvar till 2 timmar gått", finns(k) && !r.bort && /2 timmarna/.test(r.skal));
    }
    {
      const e = nyMiljo();
      const k = renKlon(e);
      const mal = path.join(e.rot, "mal-klon");
      skriv(path.join(mal, "original.txt"), 7);
      junction(path.join(k, "lank"), mal);
      // Git ser junctionen som ospårad, så den ska stå kvar. Samma mål utan git-kontrollen raderas säkert.
      e.m.tid = Date.now() + 3 * TIMME;
      kolla("klon med ospårad junction står kvar", !klonLage(k, e.m).ok);
      const ny = taBortKlon(k, e.m);
      kolla("radering av klon med junction: målet orört, klonen borta", ny >= 0 && !finns(k) && lst(path.join(mal, "original.txt"))?.size === 7);
    }
    {
      const e = nyMiljo();
      const annan = path.join(e.rot, "annan");
      fs.mkdirSync(annan);
      kolla("mapp som inte heter vt- tas aldrig bort", !klonLage(annan, e.m).ok);
      kolla("klon utanför roten tas aldrig bort", !klonLage(path.join(bas, "vt-utanfor"), e.m).ok);
    }
    // 8. Anmälan efter en push.
    {
      const e = nyMiljo();
      const k = nyKlon(e.rot);
      const reg = [{ id: "film-a", projekt: "../film-a" }, { id: "film-b", projekt: "../film-b" }];
      const a = satsa(k, [{ id: "film-a", fil: "g1" }, { id: "film-b", fil: "g2" }], reg);
      const b = satsa(k, [{ id: "film-a", fil: FIL }, { id: "film-b", fil: "g2" }, { id: "film-c" }], reg);
      kolla("bara filmen med ny fil räknas", filmerMellan(k, a, b).map((f) => f.id).join() === "film-a");
      fs.writeFileSync(path.join(k, "annat.txt"), "x");
      g(k, "add", "-A");
      g(k, "commit", "-qm", "sidan");
      const c = g(k, "rev-parse", "HEAD").trim();
      kolla("push utan ny film: ingen post, klonen står kvar", anmal(k, b, c, e.m) === 0 && lasKo(e.m).filmer.length === 0 && finns(k));
      kolla("anmälan utan film skriver senast", lasKo(e.m).senast === c);
    }
    {
      const e = nyMiljo();
      const k = nyKlon(e.rot);
      const a = satsa(k, [{ id: "film-a", fil: "g1" }]);
      const b = satsa(k, [{ id: "film-a", fil: FIL }]);
      kolla("push med ny film: posten i kön med klonen", anmal(k, a, b, e.m) === 1 && lasKo(e.m).filmer[0].kloner[0] === k);
      const ko = lasKo(e.m);
      kolla("posten pekar på rätt projekt", ko.filmer[0].projekt === "film-a");
      anmal(k, a, b, e.m);
      kolla("samma film två gånger ger en post", lasKo(e.m).filmer.length === 1);
    }
    {
      const e = nyMiljo();
      const k = nyKlon(e.rot);
      const a = satsa(k, [{ id: "film-a", fil: "g1" }, { id: "x", fil: "g" }], [{ id: "film-a", projekt: "../film-a" }, { id: "x", projekt: "../../farligt" }]);
      const b = satsa(k, [{ id: "film-a", fil: "g1" }, { id: "x", fil: "ny" }], [{ id: "film-a", projekt: "../film-a" }, { id: "x", projekt: "../../farligt" }]);
      anmal(k, a, b, e.m);
      kolla("projekt utanför roten tas inte med", lasKo(e.m).filmer.length === 0 && /inget projekt/.test(logg(e.m)));
    }
    // 9. Hela vägen genom sopa, med kön på disk.
    {
      const e = nyMiljo();
      const k = nyKlon(e.rot);
      const a = satsa(k, [{ id: "film-a", fil: "g1" }]);
      const b = satsa(k, [{ id: "film-a", fil: FIL }]);
      g(k, "push", "-q", "origin", "main");
      anmal(k, a, b, e.m);
      e.m.tid = Date.now() + 3 * TIMME;
      const svar = await sopa(e.m, { vila: 0 });
      kolla("sopa arbetar av kön: filer och klon borta, slutfilen kvar", svar === true && !finns(k) && !inget(e) && finns(path.join(e.exp, "film-a-1080p.mp4")) && lasKo(e.m).filmer.length === 0);
      kolla("sopa släpper sin pid-fil", !finns(path.join(e.m.mapp, "sopare.pid")));
      fs.writeFileSync(path.join(e.m.mapp, "sopare.pid"), String(process.pid));
      kolla("en sopare i taget", (await sopa(e.m, { vila: 0 })) === false);
    }
    {
      const e = nyMiljo();
      const k = renKlon(e);
      fs.writeFileSync(e.m.jobbFil, JSON.stringify({ jobb: [] }));
      const film2 = { id: "film-b", projekt: "film-b", kloner: [k], anmald: e.m.tid, filmKlar: false };
      medKo(e.m, (ko) => { ko.filmer.push({ ...e.film, kloner: [k], anmald: e.m.tid }, film2); });
      e.m.videorOrigin = () => [{ id: "film-a", fil: FIL }];
      const svar = await behandla({ ...e.film, kloner: [k], anmald: e.m.tid }, { ...e.m, nu: e.m.nu, klonDelas: () => true });
      kolla("klon som en annan film väntar på står kvar", finns(k) && !svar.bort);
    }
  } catch (err) {
    kolla(`provet föll: ${err.stack}`, false);
  } finally {
    try { radera(bas); } catch (e) { console.log(`provmappen ligger kvar: ${e.message}`); }
  }
  console.log(fel ? `${fel} fall fel` : "alla fall rätt");
  process.exit(fel ? 1 : 0);
}

// ─── Kommandon ────────────────────────────────────────────────────────────────────────────────────────────

const argv = process.argv.slice(2);
const flagga = (namn) => { const i = argv.indexOf(`--${namn}`); return i >= 0 ? argv[i + 1] : undefined; };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.chdir(os.tmpdir());
  const m = verkligMiljo();
  if (argv[0] === "--prov") await prov();
  else if (argv[0] === "torr") await torr(argv[1], flagga("klon"), m);
  else if (argv[0] === "sopa") await sopa(m);
  else if (argv[0] === "skarp" && argv.includes("--ja")) {
    // Bara efter Rickards ja på en plan som stannade vid taket. Samma kontroller som i kön, utan taket.
    const film = await filmPost(argv[1], m);
    const k = film && await kontrollera(film, m);
    if (!k?.ok) { console.log(`Inget borttaget: ${k?.skal ?? "filmen hittades inte"}`); process.exit(1); }
    const a = aktiv(film, m, byggMappar(film, k, m));
    if (a) { console.log(`Inget borttaget: ${a}`); process.exit(1); }
    const r = stada(film, k, m, { ja: true });
    console.log(r.stannade ? `Inget borttaget: ${r.stannade}` : `${gb(r.summa)} borttaget, se _stadning/stadning.log`);
  } else if (argv[0] === "anmal") {
    try {
      const antal = anmal(path.resolve(flagga("klon")).replace(/\\/g, "/"), flagga("fore"), flagga("efter"), m);
      // Före sopa, som kan ta bort klonen och vänta länge. Flytten får aldrig stoppa städningen.
      try { await flyttaExporter(flyttMiljo(), { omDags: true }); } catch (e) { logga(m, "-", `flytten av exporter föll: ${e.message}`); }
      if (antal || lasKo(m).filmer.length) await sopa(m);
    } catch (e) { logga(m, "-", `anmälan föll: ${e.message}`); }
  } else {
    console.log("Kommandon: torr <film-id> [--klon <klon>] · skarp <film-id> --ja · sopa · --prov");
    process.exit(1);
  }
}
