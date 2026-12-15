/**
 * Huvudena hos Cloudflare Pages (flytten 2026-11-07). verktyg/huvuden.json är källan, och public/_headers skrivs ur den vid
 * varje publicering, så att policyn inte står på ett ställe till.
 *
 * _headers har ingen «allt utom», och två regler för samma huvud slås ihop med komma. Därför tar /omslag/* bort
 * Cross-Origin-Resource-Policy från /* med en !-rad innan den sätter sitt eget värde, och /spel/* tar bort sidans
 * Content-Security-Policy innan spelens egen (SPEL_CSP i csp.mjs) sätts. /inlogg/* gör likadant med sin policy (INLOGG_CSP)
 * och med Cross-Origin-Opener-Policy, som Googles inloggningsfönster kräver som same-origin-allow-popups.
 * /verktyg/* (lärarverktygen, 2026-12-01) tar bort sidans policy och sätter VERKTYG_CSP.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const VAG = { "/(.*)": "/*", "/((?!omslag/).*)": "/*", "/videor.json": "/videor.json", "/app.(.*).js": "/app.*", "/omslag/(.*)": "/omslag/*", "/spel/(.*)": "/spel/*", "/inlogg/(.*)": "/inlogg/*", "/verktyg/(.*)": "/verktyg/*" };
// Huvuden som en regel tar bort från /* innan den sätter sitt eget värde.
const BORT = { "/omslag/*": ["Cross-Origin-Resource-Policy"], "/spel/*": ["Content-Security-Policy"], "/inlogg/*": ["Content-Security-Policy", "Cross-Origin-Opener-Policy"], "/verktyg/*": ["Content-Security-Policy"] };

export function huvudText(huvuden) {
  const regler = new Map();
  for (const r of huvuden.headers) {
    const vag = VAG[r.source];
    if (!vag) throw new Error(`cloudflare.mjs känner inte regeln ${r.source} i verktyg/huvuden.json. Lägg den i VAG.`);
    const rader = regler.get(vag) ?? [];
    for (const h of r.headers) {
      if (BORT[vag]?.includes(h.key)) rader.push(`  ! ${h.key}`);
      rader.push(`  ${h.key}: ${h.value}`);
    }
    regler.set(vag, rader);
  }
  for (const [vag, rader] of regler) for (const rad of rader) if (rad.length > 2000) throw new Error(`Ett huvud i ${vag} är över 2 000 tecken, Cloudflares gräns.`);
  return [...regler].map(([vag, rader]) => [vag, ...rader].join("\n")).join("\n") + "\n";
}

// Pages-funktionerna (functions/spel/) körs bara för spelserverns adresser och menyns filmer. Utan _routes.json skulle
// varje fil under /spel/ gå genom en funktion och kosta ett anrop i Workers-kvoten. /spel/figur/meny/* ger Range (206)
// på menyns filmer, som Safari kräver (functions/spel/figur/meny/[[fil]].js, 14/11).
// Utan spelen (15/12, tills Unreal-spelet är klart) går hela /spel/ och /inlogg/ till functions/spel/_middleware.js och
// functions/inlogg/_middleware.js, som skickar eleven till startsidan. Raden med spelserverns adresser står i commiten
// «Spelen bort från videoteket» och kommer tillbaka med git revert av den.
export const RUTTER = { version: 1, include: ["/spel", "/spel/*", "/inlogg", "/inlogg/*"], exclude: [] };

export function skrivCloudflareHuvuden(huvuden, publicDir) {
  writeFileSync(join(publicDir, "_headers"), huvudText(huvuden), "utf8");
  writeFileSync(join(publicDir, "_routes.json"), JSON.stringify(RUTTER, null, 2) + "\n", "utf8");
  console.log("public/_headers: skrivet ur verktyg/huvuden.json. public/_routes.json: /spel/ och /inlogg/ går till funktionerna, som skickar till startsidan.");
}

// Spelens webbapp (Installera-knappen, 15/11): sw.js, manifestet och appens fillista har egna regler (Cache-Control: no-cache).
Object.assign(VAG, { "/sw.js": "/sw.js", "/manifest.webmanifest": "/manifest.webmanifest", "/spel-app.json": "/spel-app.json" });
// Typsnitten och filmernas text (18/11 2026) har ?v=<innehållshash> i adressen (verktyg/publicera.mjs) och sparas i ett år.
Object.assign(VAG, { "/fonts/(.*)": "/fonts/*", "/text/(.*)": "/text/*", "/sok.json": "/sok.json" });
