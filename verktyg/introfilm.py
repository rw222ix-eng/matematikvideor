"""
Startsidans scen (Rickard 9/12): målningen först, sedan en loop där figurerna rör sig hela tiden.

    python verktyg/introfilm.py

    INTRO_CACHE=<mapp utanför repot>    sparar de låsta klippen där, så att nästa körning slipper låsningen (~4 min)
    INTRO_PROV=<mapp> INTRO_RUTOR=a:b:s  provläge: skriver bara rutorna a, a+s, ... före b som png i mappen och rör
                                         inget i public/ (för att granska loopen inzoomat)

Läser assets/intro-film/:
  plat.png        målningen i 1672x941 (ChatGPT), samma bild som klippen börjar och slutar på
  plat-bred.png   samma målning med 600 px utvidgning till vänster, 2272x941 (fonden på sidan)
  k1.mp4, k2.mp4  … klippen ur Gemini och Flow (Omni 1.2), 1280x720, plåten som start- och slutbild. Ett klipp
                  under "utsnitt" i klipp.json visar bara en del av plåten (k4, k5: stående närbilder) och sätts
                  in på sin plats
  klipp.json      grupperna: varje grupp är en ruta eller form i plat.png:s px (en figur eller två som står ihop)
                  och de klipp gruppen tar sina rörelser ur, i den ordning de spelas. Ett klipp där figuren fått
                  ett AI-fel står inte med.

Skriver public/omslag/:
  intro.jpg               fonden (plat-bred.png)
  intro-loop.mp4          loopen, bara rutan där figurerna rör sig, i klippens egen upplösning
  intro-film-mask.webp    var loopen syns i rutan (vitt) och var målningen syns (svart), mjuka kanter
och skriver rutan och loopen i INTRO_FILM i public/index.html.

Rickard 9/12 om första versionen (tre klipp i tur, stilla målning emellan): «det skall vara mer kontinuerlig
röresle hela tiden helst», och sedan «ännu mer kontinuerlig rörelse!». Varje klipp står still i början och slutet
(k1 i 3,5 s), och alla figurer rörde sig samtidigt och vilade samtidigt. Nu:
  1. varje klipp låses mot plåten (ECC, bara förskjutning) och får plåtens färger (per färgkanal en rät linje mot
     plåten i klippets stilla delar, ruta för ruta);
  2. varje grupp tar ur varje klipp bara den del där just den gruppen rör sig (stillheten före och efter klipps bort,
     och med "halla" i klipp.json också en stillhet mitt i, som blir en paus där bilden står kvar);
  3. delarna spelas efter varandra, i varje grupp för sig, så att grupperna börjar och slutar sina rörelser vid olika
     tider. Den grupp som har mest rörelse står aldrig still, de andra vilar kort mellan delarna (en grupp med
     "halla" vilar hälften av tiden i den pausen);
  4. varje del börjar och slutar mjukt (de första och sista rutorna spelas långsammare), nära plåten och tonas mot
     den i 3 rutor, och alla grupper är vid en delgräns när
     loopen börjar om, så att loopen går runt utan skarv och börjar exakt på målningen;
  5. utanför masken skrivs plåten in, så att det som står still kostar nästan inga bytes.
Avkodning med NVDEC och kodning med h264_nvenc på grafikkortet.
"""
import json, os, re, subprocess, sys
from pathlib import Path

import cv2
import numpy as np

HÄR = Path(__file__).resolve().parent.parent
KÄLLA = HÄR / "assets" / "intro-film"
UT = HÄR / "public" / "omslag"
E = 600                        # utvidgningen till vänster i plat-bred.png
STILLA = 6                     # en grupp står still så länge skillnaden mot plåten ligger högst så här över sin lägsta nivå
MARGINAL = 2                   # rutor som tas med före och efter rörelsen
TONA = 3                       # rutor i början och slutet av varje del som tonas mot plåten
MJUK = 4                       # klippets första och sista rutor i varje del spelas i halv fart och mjukt (se mjuk)
GRÄNS = 14                     # skillnad (0-255) mot plåten som räknas som rörelse i masken
FPS = 24


def las_klipp(fil):
    sond = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                                               "stream=width,height", "-of", "json", str(fil)]))["streams"][0]
    b, h = sond["width"], sond["height"]
    rå = subprocess.run(["ffmpeg", "-v", "error", "-hwaccel", "auto", "-i", str(fil), "-an", "-vf", f"fps={FPS}",
                         "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(rå, np.uint8).reshape(-1, h, b, 3)


def las_bild(fil):
    return cv2.cvtColor(cv2.imread(str(fil), cv2.IMREAD_COLOR), cv2.COLOR_BGR2RGB)


def las_och_las_fast(fil, P):
    """Klippet låst mot plåten och i plåtens färger (P: plåten i klippets upplösning, float32)."""
    F = las_klipp(fil).copy()
    n, h, b = F.shape[:3]
    Pg = cv2.cvtColor(P, cv2.COLOR_RGB2GRAY)
    grov = np.zeros((h, b), np.float32)                     # var något någon gång skiljer sig
    for i in range(0, n, 4):
        grov = np.maximum(grov, np.abs(F[i].astype(np.float32) - P).max(axis=2))
    stilla = cv2.erode((grov < 40).astype(np.uint8), np.ones((15, 15), np.uint8)) > 0
    skift = []
    for i in range(n):
        f = F[i].astype(np.float32)
        g = cv2.cvtColor(f, cv2.COLOR_RGB2GRAY)
        W = np.eye(2, 3, dtype=np.float32)
        try:
            _, W = cv2.findTransformECC(Pg, g, W, cv2.MOTION_TRANSLATION,
                                        (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 50, 1e-4),
                                        stilla.astype(np.uint8), 5)
        except cv2.error:
            pass
        dx, dy = float(W[0, 2]), float(W[1, 2])
        skift.append((dx, dy))
        if abs(dx) > .15 or abs(dy) > .15:
            f = cv2.warpAffine(f, W, (b, h), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
        for k in range(3):                                   # färgerna: rät linje mot plåten i de stilla delarna
            x, y = f[..., k][stilla][::7], P[..., k][stilla][::7]
            A = np.vstack([x, np.ones_like(x)]).T
            g_, o_ = np.linalg.lstsq(A, y, rcond=None)[0]
            f[..., k] = f[..., k] * g_ + o_
        F[i] = np.clip(f, 0, 255).round().astype(np.uint8)
    s = np.array(skift)
    print(f"  {fil.name}: {n} rutor, kameran gled högst {np.abs(s).max():.2f} px (låst), "
          f"PSNR mot plåten först/sist {psnr(F[0], P):.1f}/{psnr(F[-1], P):.1f} dB")
    return F


def las_utsnitt(fil, plat, P, ruta):
    """Ett klipp som bara visar ett utsnitt av målningen (ruta i plåtens px, t.ex. en stående närbild): låses mot
    samma utsnitt av plåten i klippets egen upplösning och läggs sedan in på sin plats i en hel ruta."""
    h, b = P.shape[:2]
    PH, PB = plat.shape[:2]
    x0, y0, x1, y1 = ruta
    sond = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                                               "stream=width,height", "-of", "json", str(fil)]))["streams"][0]
    kb, kh = sond["width"], sond["height"]
    Pc = cv2.resize(plat[y0:y1, x0:x1], (kb, kh), interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
    F = las_och_las_fast(fil, Pc)
    s = (x1 - x0) * b / PB / kb
    M = np.float32([[s, 0, x0 * b / PB + 0.5 * s - 0.5], [0, s, y0 * h / PH + 0.5 * s - 0.5]])
    ut = np.empty((len(F), h, b, 3), np.uint8)
    bas = np.clip(P, 0, 255).round().astype(np.uint8)
    for i, f in enumerate(F):
        hel = bas.copy()
        cv2.warpAffine(f, M, (b, h), dst=hel, flags=cv2.INTER_AREA, borderMode=cv2.BORDER_TRANSPARENT)
        ut[i] = hel
    return ut


def las_cachat(fil, P, plat=None, ruta=None):
    """Som las_och_las_fast (eller las_utsnitt med ruta), men sparar resultatet i INTRO_CACHE (en mapp utanför repot)
    när den är satt."""
    las = (lambda: las_utsnitt(fil, plat, P, ruta)) if ruta else (lambda: las_och_las_fast(fil, P))
    mapp = os.environ.get("INTRO_CACHE")
    if not mapp:
        return las()
    st = fil.stat()
    c = Path(mapp) / f"{fil.stem}-{st.st_size}-{int(st.st_mtime)}{'-' + '-'.join(map(str, ruta)) if ruta else ''}.npy"
    if c.exists():
        print(f"  {fil.name}: ur cachen")
        return np.load(c)
    F = las()
    Path(mapp).mkdir(parents=True, exist_ok=True)
    np.save(c, F)
    return F


def main():
    plat = las_bild(KÄLLA / "plat.png")
    bred = las_bild(KÄLLA / "plat-bred.png")
    PH, PB = plat.shape[:2]
    assert bred.shape[:2] == (PH, PB + E), bred.shape
    filer = {p.stem: p for p in KÄLLA.glob("k*.mp4")}
    kj = json.loads((KÄLLA / "klipp.json").read_text(encoding="utf8"))
    grupper, utsnitt = kj["grupper"], kj.get("utsnitt", {})
    behov = sorted({k for g in grupper.values() for k in g["klipp"]})
    saknas = [k for k in behov if k not in filer]
    if saknas:
        sys.exit(f"FEL: klipp.json nämner {saknas}, som inte finns i assets/intro-film/")
    print(f"{len(behov)} klipp: {', '.join(behov)}")

    # 1: lås och färger, i klippets egen upplösning
    h, b = las_klipp(filer[next(k for k in behov if k not in utsnitt)])[:1].shape[1:3]
    P = cv2.resize(plat, (b, h), interpolation=cv2.INTER_AREA).astype(np.float32)
    sx, sy = b / PB, h / PH                                     # plåtens px -> klippets px
    klipp = {k: las_cachat(filer[k], P, plat, utsnitt.get(k)) for k in behov}
    Pb = cv2.GaussianBlur(P, (0, 0), 1.5)
    skillnad = {k: np.stack([np.abs(cv2.GaussianBlur(f.astype(np.float32), (0, 0), 1.5) - Pb).max(axis=2).astype(np.uint8) for f in F])
                for k, F in klipp.items()}

    # Gruppernas vikter: rutan eller formen (en polygon) i klippets px, mjuka kanter, tillsammans högst 1
    vikter, rutor = {}, {}
    for namn, g in grupper.items():
        form = np.array(g["form"], np.float32) if "form" in g else \
            np.array([[g["ruta"][0], g["ruta"][1]], [g["ruta"][2], g["ruta"][1]], [g["ruta"][2], g["ruta"][3]], [g["ruta"][0], g["ruta"][3]]], np.float32)
        form = form * [sx, sy]
        w = np.zeros((h, b), np.float32)
        cv2.fillPoly(w, [(form * 16).round().astype(np.int32)], 1.0, cv2.LINE_AA, shift=4)
        vikter[namn] = cv2.GaussianBlur(w, (0, 0), 4)
        rutor[namn] = (int(form[:, 0].min()), int(form[:, 1].min()), int(np.ceil(form[:, 0].max())), int(np.ceil(form[:, 1].max())))
    summa = np.maximum(1, sum(vikter.values()))
    vikter = {n: w / summa for n, w in vikter.items()}

    # 2: varje grupps delar, bara där gruppen rör sig. "halla" i en grupp ({klipp: [[s0, s1], ...]}, sekunder i klippet)
    # delar ett klipp där figuren står still en stund mitt i: delen före slutar vid s0 och går över i en paus där
    # bilden står kvar (tavlan med triangeln), som långsamt tonas mot bilden vid s1, där nästa del börjar
    delar, hall = {}, {}                                          # hall: grupp -> index på delar som slutar i en sådan paus
    for namn, g in grupper.items():
        x0, y0, x1, y1 = rutor[namn]
        ys, xs = slice(y0, y1), slice(x0, x1)
        delar[namn], hall[namn] = [], set()
        for k in g["klipp"]:
            d = np.array([np.percentile(s[ys, xs], 99.5) for s in skillnad[k]])
            rör = np.nonzero(d > d.min() + STILLA)[0]
            if not len(rör):
                print(f"  {namn}: rör sig inte i {k}, hoppas över"); continue
            a, e = max(0, rör[0] - MARGINAL), min(len(d), rör[-1] + 1 + MARGINAL)
            hl = sorted((round(p * FPS), round(q * FPS)) for p, q in g.get("halla", {}).get(k, []))
            hl = [(p, q) for p, q in hl if a + 8 < p <= q < e - 8]
            for i, (s0, s1) in enumerate(zip([a] + [q for _, q in hl], [p for p, _ in hl] + [e])):
                if i < len(hl):
                    hall[namn].add(len(delar[namn]))
                delar[namn].append((k, s0, s1))
        langd = sum(e - a for _, a, e in delar[namn])
        print(f"  {namn}: {', '.join(f'{k} {a / FPS:.1f}-{e / FPS:.1f} s' for k, a, e in delar[namn])} = {langd / FPS:.1f} s rörelse")

    # 3: schemat. Loopen är lika lång som den grupp som rör sig längst; de andra vilar lika länge efter varje del.
    T = max(sum(len(mjuk(e - a)) for _, a, e in dl) for dl in delar.values())
    schema = {}                                                   # grupp -> lista med (klipp, tid i klippet, vikt) eller None
    i_loopen = {}                                                 # grupp -> [(start, längd, klipp)]
    for namn, dl in delar.items():
        vila = T - sum(len(mjuk(e - a)) for _, a, e in dl)
        rad = [] if dl else [None] * T                            # en grupp utan klipp står still
        i_loopen[namn] = []
        # Vilan delas lika mellan delarna. Har gruppen en paus (halla) får pauserna hälften av vilan och de andra
        # delarna resten: en kort paus tonas för fort mellan bilden före och efter (triangeln hoppade vid 0,4 s,
        # granskningen 9/12), och med hela vilan i pausen stod han nästan still i 1,8 s (samordnaren: högst ~1,5 s)
        andel = [len(dl) - len(hall[namn]) if j in hall[namn] else max(1, len(hall[namn])) for j in range(len(dl))]
        if not hall[namn] or len(hall[namn]) == len(dl):
            andel = [1] * len(dl)
        kum = [sum(andel[:j]) for j in range(len(dl) + 1)]
        for j, (k, a, e) in enumerate(dl):
            tider = mjuk(e - a)
            n = len(tider)
            i_loopen[namn].append((len(rad), n, k))
            fran_paus, till_paus = j - 1 in hall[namn], j in hall[namn]   # ingen toning mot plåten vid en sådan paus
            for i, tid in enumerate(tider):
                w = min(1.0, 1.0 if fran_paus else ton(i / TONA), 1.0 if till_paus else ton((n - 1 - i) / TONA))
                rad.append((k, a + tid, w))
            n_vila = vila * kum[j + 1] // kum[-1] - vila * kum[j] // kum[-1]
            if till_paus:                                         # (klipp, (tid före, tid efter, andel efter), vikt)
                rad += [(k, (a + tider[-1], float(dl[j + 1][1]), ton((v + 1) / (n_vila + 1))), 1.0) for v in range(n_vila)]
            else:
                rad += [None] * n_vila
        schema[namn] = rad
        print(f"  {namn}: vilar {vila / FPS:.1f} s av {T / FPS:.1f}")

    for namn, dl in i_loopen.items():
        print(f"  {namn}: delar i loopen {', '.join(f'{k} {st / FPS:.1f}-{(st + n) / FPS:.1f} s' for st, n, k in dl)}")

    def ruta(t):
        ut = P.copy()
        for namn, rad in schema.items():
            r = rad[t]
            if r is None: continue
            k, tid, w = r
            F = klipp[k]
            if isinstance(tid, tuple):                            # en paus (halla): bilden före tonas mot bilden efter
                ta, tb, f = tid
                bild = F[int(ta)] * (1 - f) + F[int(tb)].astype(np.float32) * f
            else:
                i = int(tid); f = tid - i
                bild = F[i].astype(np.float32) if f < 1e-3 or i + 1 >= len(F) else F[i] * (1 - f) + F[i + 1].astype(np.float32) * f
            ut += (bild - P) * (w * vikter[namn])[..., None]
        return ut

    # Provläge (INTRO_PROV=mapp, INTRO_RUTOR=från:till:steg i rutor): bara bilder av rutorna, inget skrivs i public/
    prov = os.environ.get("INTRO_PROV")
    if prov:
        Path(prov).mkdir(parents=True, exist_ok=True)
        a_, e_, s_ = (int(v) for v in os.environ.get("INTRO_RUTOR", f"0:{T}:12").split(":"))
        for t in range(a_, min(e_, T), s_):
            cv2.imwrite(str(Path(prov) / f"r{t:04d}.png"), cv2.cvtColor(np.clip(ruta(t), 0, 255).round().astype(np.uint8), cv2.COLOR_RGB2BGR))
        print(f"PROV: {T} rutor i loopen, bilder i {prov}")
        return

    # Masken: var loopen skiljer sig från plåten
    d = np.stack([np.abs(cv2.GaussianBlur(ruta(t), (0, 0), 1.2) - cv2.GaussianBlur(P, (0, 0), 1.2)).max(axis=2) for t in range(0, T, 2)])
    rör = (np.percentile(d, 98, axis=0) > GRÄNS).astype(np.uint8)
    rör = cv2.morphologyEx(rör, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))   # brus och glitter bort
    nm, etik, stat, _ = cv2.connectedComponentsWithStats(rör)              # små öar (stjärnor) bort
    for j in range(1, nm):
        if stat[j, cv2.CC_STAT_AREA] < 250:
            rör[etik == j] = 0
    rör = cv2.dilate(rör, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25)))
    mask = np.clip(cv2.GaussianBlur(rör.astype(np.float32), (0, 0), 9) * 1.6, 0, 1)
    ys, xs = np.nonzero(mask > 0.01)
    x0, y0 = int(xs.min()) // 8 * 8, int(ys.min()) // 8 * 8
    x1, y1 = min(b, -(-int(xs.max() + 1) // 8) * 8), min(h, -(-int(ys.max() + 1) // 8) * 8)
    if (x1 - x0) % 2: x1 -= 1
    if (y1 - y0) % 2: y1 -= 1
    print(f"Rutan i klippet {b}x{h}: x {x0}-{x1}, y {y0}-{y1} ({x1 - x0}x{y1 - y0} px, {100 * mask.mean():.0f} % av bilden rör sig)")
    m = mask[y0:y1, x0:x1]
    cv2.imwrite(str(UT / "intro-film-mask.webp"), (m * 255).round().astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 101])

    # 4-5: loopen, plåten utanför masken (lite större än sidans mask: kanten blandas där)
    m3 = cv2.dilate(m, np.ones((7, 7), np.uint8))[..., None]
    PR = P[y0:y1, x0:x1]
    ut = UT / "intro-loop.mp4"
    kod = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{x1 - x0}x{y1 - y0}",
                            "-r", str(FPS), "-i", "-", "-c:v", "h264_nvenc", "-preset", "p7", "-tune", "hq", "-rc", "vbr",
                            "-cq", "26", "-b:v", "0", "-maxrate", "2.2M", "-bufsize", "4M", "-profile:v", "high",
                            "-pix_fmt", "yuv420p", "-g", str(FPS * 2), "-bf", "3", "-movflags", "+faststart", "-an", str(ut)],
                           stdin=subprocess.PIPE)
    forsta = sista = None
    for t in range(T):
        r = PR + (ruta(t)[y0:y1, x0:x1] - PR) * m3
        r = np.clip(r, 0, 255).round().astype(np.uint8)
        if t == 0: forsta = r
        sista = r
        kod.stdin.write(r.tobytes())
    kod.stdin.close(); kod.wait()
    if kod.returncode: sys.exit(f"FEL: kodningen av {ut.name} föll")
    print(f"  {ut.name}: {ut.stat().st_size / 1e6:.2f} MB, {T / FPS:.1f} s, "
          f"PSNR mot plåten först/sist {psnr(forsta, PR):.1f}/{psnr(sista, PR):.1f} dB")
    for gammal in UT.glob("intro-k*.mp4"):
        gammal.unlink(); print(f"  {gammal.name}: borttagen (ersatt av loopen)")

    cv2.imwrite(str(UT / "intro.jpg"), cv2.cvtColor(bred, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 88, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])
    print(f"  intro.jpg: {(UT / 'intro.jpg').stat().st_size / 1e3:.0f} kB")

    # Rutan i fondens px (plat-bred.png), som sidan lägger lagret över
    rb = [round(x0 / sx + E, 1), round(y0 / sy, 1), round(x1 / sx + E, 1), round(y1 / sy, 1)]
    idx = HÄR / "public" / "index.html"
    html = idx.read_text(encoding="utf8")
    ny = re.sub(r"(const INTRO_FILM = \{\n    ruta: )\[[^\]]*\]", rf"\g<1>[{', '.join(f'{v:g}' for v in rb)}]", html, count=1)
    ny = re.sub(r'(\n    loop: )"[^"]*"', r'\g<1>"omslag/intro-loop.mp4"', ny, count=1)
    if ny != html:
        idx.write_text(ny, encoding="utf8")
        print("public/index.html: INTRO_FILM uppdaterad (kör bygg.mjs för ?v=).")
    print("KLAR")


def mjuk(n):
    """Tiderna (i klippets rutor) för en del på n rutor, med mjuk start och mjukt slut: de första och sista MJUK
    rutorna spelas över dubbelt så många rutor med jämn acceleration, så att en rörelse som börjar med full fart i
    klippet (k1:s slag, granskningen 9/12) inte rycker till när den kommer efter en stilla del."""
    m = min(MJUK, n // 4)
    if m < 2:
        return [float(i) for i in range(n)]
    R = 2 * m
    start = [m * (j / R) ** 2 for j in range(R)]
    mitt = [float(i) for i in range(m, n - m)]
    slut = [(n - 1) - m * ((R - j) / R) ** 2 for j in range(1, R + 1)]
    return start + mitt + slut


def ton(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def psnr(a, b):
    return 10 * np.log10(255 ** 2 / max(1e-6, float(np.mean((a.astype(np.float32) - b) ** 2))))


if __name__ == "__main__":
    main()
