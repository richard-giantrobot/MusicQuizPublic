---
name: quiz-maken
description: Maakt, breidt uit en controleert vragenpakketten voor de muziekquiz Plaat voor je kop (content/packs/*.js), met nagezochte feiten, werkende clips en fragmenten, en een goede mix van spellen en moeilijkheid. Gebruik deze skill bij elk verzoek om een quiz, pakket, ronde of vraag te maken, vervangen, verbeteren of nakijken, zoals "maak een quiz over de jaren 80", "pakket 7", "nog een paar vragen over metal", "deze vraag is te moeilijk" of "klopt dit antwoord", ook als het woord pakket niet valt.
---

# Quiz maken

Een pakket is een JavaScript-bestand in `content/packs/`. Het spel controleert bij het starten alleen de vorm. Of een antwoord klopt, een clip speelt en een vraag leuk is, moet hier geregeld worden: op de avond zelf is er geen tweede kans.

Lees vóór het schrijven:
- `references/vraagtypes.md`: alle antwoordvormen, media en invalshoeken, met hun grenzen, en wat er nog kan zonder nieuwe code.
- `references/spellen.md`: per spel de vaste waarden, een voorbeeld en de valkuilen.
- een bestaand volledig pakket, bijvoorbeeld `content/packs/5-jukebox.js`, voor toon en niveau.

## 1. Opdracht bepalen

Neem uit het verzoek: thema, genre of decennium, aantal vragen, publiek. Wat ontbreekt vul je zo in, en je noemt het kort:
- 40 vragen, ongeveer een uur, volgens de standaardopbouw hieronder;
- een gemengd Nederlands gezelschap van verschillende leeftijden;
- alle genres en decennia; kerstronde alleen bij een kerstquiz.

Vraag alleen iets als het antwoord de hele quiz verandert. Gaat het om één vraag of ronde, doe dan alleen dat deel en laat de rest van het pakket staan.

Standaardopbouw (rondes uit `content/spellen.js`):

| Ronde | Vragen |
|---|---|
| kijkbuis | 3 clip, 2 zingdoor |
| toerental | 3 traag, 2 achteruit |
| bodem | 5 bodem |
| tijd | 3 jaar, 2 volgorde |
| kaarten | 2 hoes, 3 wie |
| leen | 4 origineel |
| film | 4 film |
| kerst | 4 kerst |
| alles | 3 inzet |

Bij een korter of thematisch pakket mag een ronde weg of een andere verhouding krijgen. Houd wel afwisseling, zet vragen van hetzelfde spel bij elkaar (elk nieuw spel krijgt uitleg op tv) en eindig met `alles`.

De 13 spellen in de tabel zijn de basis. Vraagt de gebruiker om iets nieuws, of past een thema er slecht in, kies dan een variant uit `references/vraagtypes.md`, deel 4.

## 2. Nummers kiezen

**Alleen nummers uit de Top 2000.** Elk nummer dat in een vraag of onthulling klinkt of waar de vraag over gaat, staat in de Top 2000 van NPO Radio 2, editie 2026 (het adres staat bovenaan `scripts/zoek.mjs`). Dat geldt ook voor de platen bij `jaar` en `volgorde`, het nummer bij een hoes of artiest, en allebei de versies bij `origineel`. Foute opties hoeven er niet in te staan. `controle.mjs` geeft een FOUT bij elke track die niet in de lijst staat.

- Zoek elk nummer eerst op met `zoek.mjs top2000`, vóór je tracks, clips en feiten opzoekt.
- Levert een thema, genre of ronde te weinig nummers op, maak die ronde dan korter of laat hem weg, en meld dat. Wijk alleen van de regel af als de gebruiker dat zelf vraagt.
- Pakketten van vóór deze regel hoef je niet om te bouwen; pas hem daar toe op de vragen die je toevoegt of vervangt.

Draai eerst `node .claude/skills/quiz-maken/scripts/controle.mjs --gebruikt`. Dat toont welke nummers al in een pakket zitten. Een nummer komt maar één keer voor over alle pakketten, want mensen spelen er meerdere.

Zo vind je kandidaten en schat je hoe bekend ze zijn bij een Nederlands publiek:

```bash
node .claude/skills/quiz-maken/scripts/zoek.mjs top2000 --jaar 1980-1989 --top 500   # per periode
node .claude/skills/quiz-maken/scripts/zoek.mjs top2000 "golden earring"              # artiest of titel
```

Hoog in de lijst betekent meestal makkelijk. De lijst is wel eenzijdig: veel rock en klassiekers, weinig dance, hiphop, metal, carnaval, kinderliedjes en recente hits. Zoek daarom gericht op artiesten uit die hoeken, zodat ze toch meedoen voor zover ze in de lijst staan.

Maak dan een lijst van alle nummers met spel, invalshoek, jaar, genre en land, voordat je vragen uitschrijft. Zo zie je scheefgroei op tijd:
- **Herkenbaar**: de meeste nummers kent bijna iedereen van het refrein. Reken op ongeveer de helft makkelijk, een derde gemiddeld en een paar lastige.
- **Gespreid**: bij een algemeen pakket alle decennia vanaf de jaren 50, met pop, rock, dance, hiphop, metal en Nederlandstalig, voor zover de lijst dat toelaat. Een artiest hooguit één keer als antwoord.
- **Verschillende invalshoeken**: wissel binnen een ronde af waar de vraag over gaat (`references/vraagtypes.md`, deel 3). Vooral `bodem`, `film`, `kerst` en `inzet` worden snel eentonig.
- **Voor iedereen iets**: wie alleen jaren 60 of alleen TikTok kent, moet ook punten halen.

Bij een thema geldt spreiding binnen dat thema.

## 3. Opzoeken

Haal id's nooit uit je geheugen. Een verzonnen id ziet er echt uit en speelt een ander nummer, of niets.

```bash
node .claude/skills/quiz-maken/scripts/zoek.mjs track "toto africa"          # track-id's bij Apple
node .claude/skills/quiz-maken/scripts/zoek.mjs clip f4Mc-NYPHaQ             # titel, kanaal, lengte, insluitbaar
node .claude/skills/quiz-maken/scripts/zoek.mjs tekst "toto" "africa"        # songtekst met tijden (lrclib)
node .claude/skills/quiz-maken/scripts/zoek.mjs top2000 "bohemian"           # notering in de Top 2000
```

- **Track**: neem de originele opname. Weer live, remaster met andere mix, karaoke, "tribute" en heropnames, behalve als de vraag daarover gaat. Het jaar bij Apple is vaak dat van een heruitgave of verzamelaar; gebruik het niet als bron.
- **Clip**: vind het YouTube-id met WebSearch ("artiest titel official video youtube") en haal het daarna door `zoek.mjs clip`. Neem het officiële kanaal van artiest of label.
- **Feiten**: zoek antwoord, jaartal en elk feit in `story` op, bij voorkeur op Wikipedia plus een tweede bron als het opvallend of omstreden is. Kun je iets niet bevestigen, kies dan een ander feit of een andere vraag. Controleer ook of de foute opties echt fout zijn.
- **Top 2000**: het Excel-bestand van NPO Radio 2 is de bron voor elke vraag over de Top 2000; het adres staat bovenaan `zoek.mjs`. Het bevat alleen de editie van 2026: positie, titel, artiest en jaar. Voor eerdere edities, records of "nog nooit op 1" is een andere bron nodig. Noem in de vraag altijd de editie, en zet het adres in `BRONNEN.md`. Het jaartal in de lijst helpt bij het kiezen, maar controleer het voor `jaar` en `volgorde`.
- **Jaar** is het jaar waarin de single uitkwam. Wijkt het albumjaar of de Nederlandse hit af, kies dan voor `jaar` en `volgorde` liever een ander nummer.

Houd de bronnen meteen bij; achteraf terugzoeken kost dubbel werk.

## 4. Vragen schrijven

- **Eén goed antwoord.** Stel je een betweter op de bank voor: kan die een tweede antwoord verdedigen? Dan herschrijven. Zet een peildatum bij wat kan veranderen ("t/m 2025").
- **Foute opties zijn geloofwaardig**: zelfde soort, tijd en lengte. Een grapje mag, als er genoeg echte twijfel overblijft.
- **Verklap niets.** Het antwoord mag niet te horen of te zien zijn in `media`, of volgen uit `prompt` of `jaar`. Zingt het fragment het antwoord, gebruik dan `media: { bed: true }` met `lead: 3`. Verklapt het decennium iets, gebruik dan `jaarNa` in plaats van `jaar`.
- **Kort**: `prompt` hooguit 85 tekens, opties hooguit ongeveer 40. Men leest van de bank af.
- **`story`** is één tot drie zinnen, 60 tot 220 tekens, met iets dat je morgen doorvertelt. Klinkt er bij de onthulling een nummer dat nog niet genoemd is, sluit dan af met "Je hoort …". Het verhaal wordt voorgelezen, maar verschijnt zonder quizmaster ook op tv: geen spelregels of aanwijzingen voor de quizmaster.
- **`accept`** bevat ook gangbare andere schrijfwijzen, afkortingen en korte titels. Hoofdletters, accenten, lidwoorden en kleine typefouten vangt het spel zelf op.
- **Taal**: gewoon Nederlands, gekrulde aanhalingstekens (“ ” en ’). Geen vragen die leunen op iemands leed, uiterlijk of afkomst.
- **Songteksten**: citeer alleen de ene regel die Zing door nodig heeft. De opties staan in de taal van het liedje, zodat je ze kunt meezingen.

Verdeel de goede antwoorden gelijk over de vier posities, zonder patroon. Het spel husselt de opties bij elke keer spelen, dus verwijs in `prompt` of `story` nooit naar een letter of plek.

## 5. Opslaan

- Bestand: `content/packs/<nummer>-<naam>.js`, id's `<nummer>-<kort>`. Neem kop, exports en volgorde van velden over van een bestaand pakket.
- `genres` en `decennia`: `'alle'`, of een lijst bij een thema. Een test in `test/game.test.js` ("elk pakket zegt voor welke genres en decennia het is") eist nu nog dat elk pakket alle genres en decennia heeft. Pas bij een themapakket alleen die regel aan, en meld dat.
- Zet per vraag de bronnen in `content/BRONNEN.md`, onder een kop `## <bestandsnaam zonder .js>`, en vul de datum bovenaan aan.
- Noemt `README.md` het aantal quizzen, werk dat dan bij.

## 6. Controleren

```bash
node .claude/skills/quiz-maken/scripts/controle.mjs <pakket-id>
npm test
```

Meldt de controle dat YouTube tijdelijk blokkeert, wacht dan en draai hem later nog eens; herhalen maakt het erger. Tot die tijd zijn de lengtes van de genoemde clips niet nagekeken, en dat hoort in de oplevering.

Los elke FOUT op. Bekijk elke LET OP: los hem op, of weet waarom het zo goed is. Vergelijk de lijst met opgezochte tracks met wat je bedoelde.

Loop daarna alle vragen nog eens langs alsof je speelt en het antwoord niet kent. Lees elk feit terug naast zijn bron, niet uit je hoofd.

Wat een script niet kan horen: of het fragment het antwoord verklapt, of Zing door op de goede tel stopt, en of er in een stomme clip titel of tekst in beeld komt. Kun je het niet zelf afspelen, noem dan precies welke vragen iemand nog moet beluisteren of bekijken. Zeg nooit dat ze getest zijn als dat niet zo is. Wijs daarbij op `npm run controle <pakket-id>`: daar speelt de gebruiker elke vraag af, geeft een oordeel en kopieert een verslag dat je kunt verwerken.

## 7. Opleveren

Meld kort: naam en opbouw, resultaat van controle en tests, eigen keuzes, en de lijst met vragen die nog beluisterd of bekeken moeten worden. Zet geen antwoorden in het bericht zonder te waarschuwen: misschien speelt de gebruiker zelf mee. Commit alleen op verzoek.
