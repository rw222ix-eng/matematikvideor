// Spelen är borta från videoteket sedan 15/12, tills Unreal-spelet är klart (Rickard: «Det ska bara vara filmerna där»).
// Varje adress under /spel/ (spelsidorna, spelserverns adresser och menyns filmer) skickar eleven till videotekets
// startsida, med klassen om den står i adressen. Funktionerna bredvid körs inte. _routes.json (verktyg/cloudflare.mjs)
// skickar hela /spel/ hit. Spelen kommer tillbaka med git revert av commiten «Spelen bort från videoteket».
export const onRequest = ({ request }) => {
  const adress = new URL(request.url);
  const klass = adress.searchParams.get("klass");
  const mal = klass && /^[A-Za-z0-9_-]{1,24}$/.test(klass) ? `/?klass=${klass}` : "/";
  return new Response(null, { status: 302, headers: { Location: mal, "Cache-Control": "no-store" } });
};
