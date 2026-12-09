# Startsidans scen: plåt och klipp (Rickard 9/12)

Rickard 9/12: «första välkomnssidan på videoteket skall göras bättre för just nu glitchar han som mäter på kalkstenen hans
arm liksom försvinner när han rör på sig ... det kanske vore bättre att animera eller ja göra en video med omni 1.2 varvat
med plåtar från chat gpt som loopar för att bygga scenen mer seamless och utan artifakter»

## Plåten (ChatGPT, projektet «Skapa bilder till matematikvideos»)

Ändring av `assets/intro-scen/grund2-b.png` (den förra fonden), chatten /c/6b1982bf-0174-83ea-a4ae-95b5c215cee2.
Tavlan var tom, och i ett klipp skulle Omni skriva krumelurer på den. Nu har den kritfigurer utan text, som matematikern
kan följa med kritan.

> Edit the attached image. Keep the whole image exactly as it is (same framing, same size, same light, same colours, same
> brush strokes); change only what is described: On the large dark slate board on the tower wall, add a few simple
> geometric drawings in white chalk, as if the mathematician has been working on them: on the left half of the board a
> large right-angled triangle with a small square drawn on each of its three sides, and on the right half a circle with
> one straight line from its centre to its edge. The chalk lines are thin, slightly uneven and hand-drawn, with a faint
> dusty haze, lit warmly by the lantern. Only lines and shapes: no letters, no numbers, no symbols and no writing of any
> kind on the board. The mathematician still stands at the right end of the board with his chalk hand touching the
> board, exactly as now. Exactly two arms and two hands for every person. Nothing else in the image changes.

`plat.png` är svaret (1672x941). `plat-bred.png` är `grund2-bred.png` med svaret inlagt från x 600 (utvidgningen till
vänster står kvar, skarven skiljer under 3 nivåer).

## Klippen (Gemini, Omni 1.2)

Plåten laddas upp två gånger (startbild-…, slutbild-…), ett klipp per chatt. Varje prompt börjar med inledningen.

Inledning:

> The first attached image is the START FRAME of the video. The second attached image is the END FRAME: the last frame of
> the video must be exactly this image, unchanged. The video begins exactly on the first image and ends exactly on the
> second. The camera is locked off on a tripod: no zoom, no pan, no shake, the framing never changes. Keep the oil
> painting style of the image. A calm, quiet night.

### k1: slagen

> All four men move at the same time, each busy with his hands. The standing stonemason in the leather apron lifts the
> long-handled sledgehammer up over his right shoulder with both hands and strikes it down onto the first iron wedge, two
> times, with a small puff of stone dust at each strike; after the second strike the hammer head rests on the wedge
> exactly as at the start. Meanwhile the kneeling stonemason on the right slides the wooden measuring rod a little to the
> left along the top of the block with both hands, holds it still, and slides it back to where it was. The mathematician
> at the board moves his chalk slowly along one side of the chalk triangle, following the line that is already there,
> and then brings his hand back to where it was. The astronomer on the tower keeps his eye at the eyepiece and turns the
> telescope very slightly with his hands, then back. The lantern flame flickers softly and the stars twinkle. Every man
> keeps his face turned exactly the way it is in the image and has exactly two arms and two hands at all times. The
> sledgehammer, the measuring rod, the chalk and the telescope stay whole and never vanish, bend or double. The chalk
> drawings on the board never change and nothing new is drawn. No new people, no text.

### k2: vilan

> All four men move at the same time, each busy with his hands. The standing stonemason in the leather apron lets the
> sledgehammer rest, takes his right hand off the handle and wipes the sweat from his forehead with the back of his
> forearm, then grips the handle again with both hands; the hammer head stays on the first wedge the whole time. Meanwhile
> the kneeling stonemason on the right lifts the wooden measuring rod a hand's width, lays it down again a little further
> to the right along the top edge of the block, then moves it back to where it was. The mathematician at the board lowers
> his chalk hand to his chest, rubs the chalk between his fingers, and raises it to the board again where it was. The
> astronomer on the tower slowly straightens up from the telescope, stands upright for a moment looking up at the sky,
> and bends down to the eyepiece again. The lantern flame flickers softly and the stars twinkle. Every man keeps the same
> face and has exactly two arms and two hands at all times. The sledgehammer, the measuring rod, the chalk and the
> telescope stay whole and never vanish, bend or double. The chalk drawings on the board never change and nothing new is
> drawn. No new people, no text.

### k3: mätaren och astronomen

Gemini-chatten «Night Workshop Animation» (/app/98c7938c891cbd2f). Kortare prompt i en ny chatt, efter att Gemini svarat
«Something went wrong» på den längre. Den har en egen, kortare inledning:

> The first attached image is the START FRAME and the second attached image is the END FRAME. The video begins exactly on
> the first image and ends exactly on the second, unchanged. Locked-off camera, no zoom, no pan, no shake. Keep the oil
> painting style. A calm night.
>
> The kneeling stonemason on the right is the busiest: he slides the measuring rod along the top of the block to the left,
> checks it against the iron wedges, taps the nearest wedge with his finger, and slides the rod back to where it was. At
> the same time the astronomer on the tower lifts his head from the eyepiece, points up at the sky with his free hand, and
> bends back to the telescope. The man at the chalkboard draws his chalk slowly around the edge of the chalk circle
> without adding any new line. The stonemason with the sledgehammer shifts his grip on the handle and rolls his
> shoulders; the hammer head stays on the wedge. The lantern flame flickers. Everyone keeps exactly two arms and two hands,
> and the tools never vanish or double. The drawings on the board do not change.

I k3 visas plåten där astronomen står (`klipp.json`), eftersom hans ansikte blir mörkt och handen suddig när han rätar
på sig.

### Stående närbilder (utsnitt)

Rickard 9/12 21.29 underkände versionen där kritan och tumstocken var ritade i kod: mätaren stod still och
matematikern ritade utan att något hände. k4 och k7 (Gemini) och k5 (Flow) är därför nya klipp i stående format (Stående
9:16), med start- och slutbild ur plåten x 1142–1672, y 0–941 (530×941, uppskalad till 1080×1920). De står under
`utsnitt` i `klipp.json` och sätts in hela i sina grupper, utan något ritat ovanpå.

### k4: mätaren (g1)

Gemini-chatten «Stonemason and Blackboard» (/app/a8cddd1e1b1e772c). Start och slut är samma närbild. Matematikern
i klippet används inte, eftersom ingen ny linje syns på tavlan.

> The first attached image is the START FRAME of the video. The second attached image is the END FRAME: the last frame of
> the video must be exactly this image, unchanged. The video begins exactly on the first image and ends exactly on the
> second. The camera is locked off on a tripod: no zoom, no pan, no shake, the framing never changes. Keep the oil
> painting style of the image. A calm, quiet night.
>
> Both men move at the same time, the whole time, with natural, continuous movements. The kneeling stonemason in the
> lower right is measuring the height of the stone block. The wooden piece under his hands is a folding carpenter's ruler
> made of hinged pale-yellow wooden segments with black marks. He takes it in both hands, unfolds it segment by segment
> and lets it hang straight down along the front face of the block, holds the top end against the top edge of the stone
> with one hand, leans in and looks closely at the marks while sliding the thumb of his other hand along the ruler, then
> folds the segments back up with both hands and lays the folded ruler on the top edge of the block exactly where it was
> at the start. The man at the blackboard draws with his white chalk: with a firm, clearly visible chalk stroke he draws
> a straight line across the circle through its centre, from one edge of the circle to the other, the line appearing
> exactly under the tip of his chalk as his hand moves; he lowers his hand and looks at the line for a moment, then wipes
> the new line away with the side of his hand so that the board looks exactly as at the start, and brings his chalk hand
> back to where it was. The triangle, the squares, the circle and the short line that are already on the board never
> change. The lantern flame flickers softly. The man at the very top of the image stays still. Each man has exactly two
> arms and two hands at all times and keeps the same face. The ruler and the chalk stay whole and never vanish, bend or
> double. No new people, no text, no letters or numbers.

### k5: matematikern (Flow, A och B)

Google Flow (Rickards ja 9/12 22.13, provet av Flow), projektet https://flow.google.com/project/083a1eb1-2093-4a3c-90af-b2b6f38c08c6:
Video, Bildrutor, 9:16, Omni 1.2 Flash, 720p, 10 s, 30 krediter per klipp. Start- och slutbilderna är samma stående
utsnitt som k4 (1080×1920). Den ritade bilden är plåten med en Thales-triangel i cirkeln, ritad i kritans stil
(diametern från vinkel 150° till −30°, toppen vid −100°, cirkelns mitt (1344,5; 420), radie 30,5).

k5 är A och B efter varandra, med 0,125 s övertoning (`xfade`), utan ljud. Första omgången underkändes: i B drev ett
brunt rökmoln över tavlan (prompten bad om «faint dusty haze») och en suddad linje kom tillbaka. Prompterna nedan är
omtagningarna, som används.

A, han ritar triangeln (start tom tavla, slut ritad):

> The video begins exactly on the start frame and ends exactly on the end frame, unchanged. The camera is locked off on
> a tripod: no zoom, no pan, no shake, the framing never changes. Keep the oil painting style of the image. A calm,
> quiet night.
>
> The man at the blackboard draws a new figure inside the chalk circle, and he moves the whole time with natural,
> continuous movements, facing the board. With his white chalk and firm, clearly visible strokes he draws a triangle
> inside the circle, one straight line at a time: first a long straight line across the circle through its centre, from
> the lower left edge of the circle to the upper right edge; then from that upper right end a line to the top of the
> circle; then from the top a line back down to the lower left end, so that the three lines form a triangle whose three
> corners touch the circle. Each chalk line appears exactly under the tip of his chalk as his hand moves along it, and
> it stays on the board. He draws only these three straight lines: no other line, curve or mark appears on the board.
> Between the lines he lifts the chalk, leans back a little and looks at the drawing. At the end the board looks exactly
> like the end frame, and his chalk hand rests exactly where it is in the end frame. The short line from the centre of
> the circle, the circle itself and the triangle with the squares on the left half of the board never change. The
> kneeling stonemason in the lower right stays still with his hands on the stone. The man at the very top of the image
> stays still. The lantern flame flickers softly. The man at the board has exactly two arms and two hands at all times
> and keeps the same face. The chalk stays whole and never vanishes or doubles. No new people, no text, no letters or
> numbers.

B, han suddar triangeln (start ritad, slut tom tavla):

> The video begins exactly on the start frame and ends exactly on the end frame, unchanged. The camera is locked off on
> a tripod: no zoom, no pan, no shake, the framing never changes. Keep the oil painting style of the image. A calm,
> quiet night.
>
> The man at the blackboard erases the triangle inside the chalk circle, and he moves the whole time with natural,
> continuous movements, facing the board. He keeps the chalk in his fingers and rubs the three straight lines of the
> triangle away with the side of the same hand, one line at a time, with slow, firm strokes. Each line disappears
> completely exactly where his hand passes over it, and an erased line never comes back. The board stays clean and
> dark: no dust cloud, no smoke, no haze and nothing floating in the air. His hands stay up at the circle the whole
> time. The circle itself and the short line from its centre stay on the board and are not erased. Then he brings his
> chalk hand back to the board, exactly where it is in the end frame. At the end the board looks exactly like the end
> frame. The kneeling stonemason in the lower right stays still with his hands on the stone. The man at the very top of
> the image stays still. The lantern flame flickers softly. The triangle with the squares on the left half of the board
> never changes. The man at the board has exactly two arms and two hands at all times and keeps the same face. The
> chalk stays whole and never vanishes or doubles. No new people, no text, no letters or numbers.

Kvar i omtagningarna, godtaget som lindrigt: i A växer den korta linjen från mitten ut till cirkelns kant just när
kritan lämnar den (0,25–0,5 s), och i B krymper samma linje tillbaka från kanten (6–7 s) medan kritan går längs den.

### k7: matematikern ritar och suddar en kvadrat (Gemini)

Samordnaren 9/12 efter A2 och B2: matematikern stod still cirka 10 av 25,7 s, så han fick ett klipp till där han
ritar och suddar en annan figur. Gemini-chatten «Blackboard Chalk Animation» (/app/8dfc18c5c00076fd, första svaret
var «Something went wrong», «Gör om» gav klippet), stående 9:16, start och slut samma närbild som k4. Han ritar
kvadraten linje för linje under kritan, står och tittar på den och suddar den sida för sida. Lindrigt: den korta
linjen från mitten försvinner när han börjar rita (0,5 s) och kommer tillbaka när kritan är där igen (8,5 s). Ett
andra försök med en mening om att den korta linjen ska stå kvar (/app/fbb5e8d720a9514a) blev sämre: linjen försvann,
växte och krympte flera gånger.

k7.mp4 är lagad (granskningen 9/12): första gången handen sveper över kvadraten suddar den vänstra sidan, men över-,
höger- och nederkanten bleknade också i rutorna 157–167, där handen inte var, och kom sedan tillbaka. I de rutorna är
tavlan kring cirkeln (klippets px x 221–329, y 514–627) ersatt med medianen av rutorna 171–180, där kvadraten står
utan vänstra sidan, utom där handen och ärmen är, med 4 rutors toning in och ut. Inget är ritat: det är klippets egna
pixlar. Skriptet och originalet ligger utanför repot (lagringsmappen n9/k7/laga_k7.py och k7-original.mp4).

> The first attached image is the START FRAME of the video. The second attached image is the END FRAME: the last frame of the video must be exactly this image, unchanged. The video begins exactly on the first image and ends exactly on the second. The camera is locked off on a tripod: no zoom, no pan, no shake, the framing never changes. Keep the oil painting style of the image. A calm, quiet night.
>
> The man at the blackboard draws a square and then erases it, and he moves the whole time with natural, continuous movements, facing the board. First, with his white chalk and firm, clearly visible strokes, he draws a square inside the chalk circle, one straight line at a time, so that its four corners touch the circle. Each thick white chalk line appears exactly under the tip of his chalk as his hand moves along it, and it stays on the board. When the square is finished it stays clearly visible on the board while he leans back for a moment and looks at it. Then he wipes the four lines of the square away with the side of his chalk hand, one line at a time, with firm strokes. Each line disappears completely exactly where his hand passes over it, and an erased line never comes back. The board stays clean and dark: no dust cloud, no smoke, no haze and nothing floating in the air. At the end the board looks exactly like the end frame, and his chalk hand rests exactly where it is in the end frame. The circle itself, the short line from its centre and the triangle with the squares on the left half of the board never change. The kneeling stonemason in the lower right stays still with his hands on the stone. The man at the very top of the image stays still. The lantern flame flickers softly. The man at the board has exactly two arms and two hands at all times and keeps the same face. The chalk stays whole and never vanishes or doubles. No new people, no text, no letters or numbers.

### k8: mätaren, tumstocken led för led (Gemini), används inte

Ett försök att ersätta k4 (g1), där tumstocken blir en klump mellan händerna när han fäller ihop den. Gemini-chatten
«Stonemason Measuring Stone» (/app/45e90083f05a5324), stående 9:16, samma närbild. Klippet blev sämre än k4 och
ligger inte i repot:

- tumstocken blir en blek skiva, nästan som papper, eller två stavar som korsas när den fälls ut, och den byter färg
  från gul till grå och viker sig i en trasig vinkel;
- han lyfter den så högt att spetsen och handen går över tavlans underkant (plåten y < 555 vid x 1340–1440), där
  matematikerns form tar vid, och där tonas de bort. I k4 når tumstocken inte dit.

Ett nytt försök behöver hålla tumstocken under tavlans underkant och säga att den är gul hela tiden.

> The first attached image is the START FRAME of the video. The second attached image is the END FRAME: the last frame of the video must be exactly this image, unchanged. The video begins exactly on the first image and ends exactly on the second. The camera is locked off on a tripod: no zoom, no pan, no shake, the framing never changes. Keep the oil painting style of the image. A calm, quiet night.
>
> The kneeling stonemason in the lower right measures the height of the stone block, and he moves the whole time with natural, continuous movements. The wooden piece under his hands is a folding carpenter's ruler: six thin, flat, straight pale-yellow wooden segments with black marks, joined end to end by small brass hinges. He picks it up with both hands and unfolds it one segment at a time, each segment swinging open around its hinge until the ruler is one long straight stick. He lets it hang straight down along the front face of the block, holds the top end against the top edge of the stone with one hand, leans in and looks closely at the marks while sliding the thumb of his other hand down along the ruler. Then he folds it back up one segment at a time, each straight segment swinging around its hinge and lying flat on the one before, so that the separate segments stay clearly visible as a thin, neat stack, and he lays the folded ruler on the top edge of the block exactly where it is at the start. The ruler is always made of straight, rigid segments: it never bends, melts, thickens or turns into a block of wood, and it never vanishes or doubles. The man at the blackboard stays still with his chalk hand at the board, and the board never changes. The man at the very top of the image stays still. The lantern flame flickers softly. The stonemason has exactly two arms and two hands at all times and keeps the same face. No dust cloud, no smoke, no haze and nothing floating in the air. No new people, no text, no letters or numbers.
