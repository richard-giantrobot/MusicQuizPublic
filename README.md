# Plaat voor je kop

Een kerst-muziekquiz voor thuis. De tv is het podium, iedereen speelt mee op zijn eigen telefoon en één iemand is quizmaster. Liever allemaal meespelen? Dat kan ook, dan loopt de quiz vanzelf. Een quiz duurt ongeveer een uur en er zitten er dertien in.

## Zo werkt het

Eén computer draait het spel. De rest gaat via de browser; niemand hoeft een app te installeren.

| Scherm | Adres | Voor wie | Wachtwoord |
|---|---|---|---|
| Tv | `/tv` | de computer die aan de tv hangt | quizmaster |
| Afstandsbediening | `/host` | de telefoon van de quizmaster | quizmaster |
| Speler | `/` | de telefoons van alle spelers (tot 24) | spelers, zit al in de QR-code |

De tv toont de vragen en speelt de muziek. De spelers antwoorden op hun telefoon. De quizmaster ziet de antwoorden, bepaalt het tempo en leest het verhaal achter het nummer voor. **De quizmaster speelt dus niet mee.** Wil je dat iedereen meedoet, speel dan [zonder quizmaster](#zonder-quizmaster).

> Spelen er mensen mee die deze pagina ook kennen? In `content/` staan alle antwoorden. Niet spieken.

## Wat heb je nodig

- Een computer (Mac, Windows of Linux) met [Node.js](https://nodejs.org), versie 20.12 of nieuwer. Kies op de site de LTS-versie.
- Google Chrome op die computer, en een kabel naar de tv. Zet het geluid op de tv.
- Internet: de clips komen van YouTube, de fragmenten en hoezen van Apple.
- Alle telefoons op **dezelfde wifi** als de computer, dus niet op 4G of een gastnetwerk.
- Liefst YouTube Premium. Zonder kan er reclame door de vragen heen komen.

## Installeren

1. Download het spel: groene knop **Code**, dan **Download ZIP**, en pak het uit. Of met git:
   ```bash
   git clone https://github.com/richard-giantrobot/MusicQuizPublic.git
   ```
2. Open een terminal in die map (Mac: Terminal, Windows: PowerShell) en installeer wat het spel nodig heeft:
   ```bash
   npm install
   ```
3. Kopieer `.env.example` naar `.env` en kies daarin je eigen wachtwoorden:
   ```
   JOIN_PASSWORD=sneeuwbal
   HOST_PASSWORD=iets-wat-de-spelers-niet-raden
   ```
   Kopiëren gaat met `cp .env.example .env` (Mac, Linux) of `copy .env.example .env` (Windows).

Wil je dat gasten makkelijk op je wifi komen? Zet dan ook de naam en het wachtwoord in `.env`. Ze staan daarna op de tv, met een eigen QR-code die een telefoon meteen met de wifi verbindt:
```
WIFI_NAME="Ons huis"
WIFI_PASSWORD="geheim#123"
```
Op Windows, Linux en oudere Macs mag je `WIFI_NAME` leeg laten; het spel zoekt de naam dan zelf op. Nieuwere Macs geven hem niet prijs.

Sla je stap 3 over, dan is het spelerswachtwoord `kerstplaat` en krijg je bij elke start een nieuw quizmaster-wachtwoord in de terminal.

## De quiz starten

1. Start het spel, en laat de terminal openstaan:
   ```bash
   npm start
   ```
   In de terminal verschijnen de adressen en wachtwoorden. Vraagt je computer of Node verbindingen mag ontvangen? Kies **Sta toe**, anders komen de telefoons er niet in.
2. **Tv**: log in Chrome in op youtube.com als je Premium hebt. Open daarna `http://localhost:2000/tv`, vul het quizmaster-wachtwoord in en klik rechtsboven op de knop voor volledig scherm (of druk op **F**). Met **Escape** ga je terug. Hangt er een andere computer aan de tv dan die waar het spel op draait? Open daar dan niet het ip-adres, maar het adres met een naam: `http://192-168-1-20.sslip.io:2000/tv` als het ip-adres `192.168.1.20` is. Op een ip-adres weigert YouTube veel clips.
3. **Quizmaster**: open op je telefoon het quizmaster-adres uit de terminal, bijvoorbeeld `http://192.168.1.20:2000/host`, en vul hetzelfde wachtwoord in.
4. **Spelers**: scan de QR-code op de tv, vul je naam in en kies een kop of foto.
5. Kies op de afstandsbediening een quiz en tik op **Start de show**.

Doe vooraf een proefrondje met **Testvragen** (10 vragen), zodat je zeker weet dat beeld en geluid het doen.

## Voor de quizmaster

De grote gele knop onderaan zet altijd de volgende stap: uitleg, vraag, antwoorden dicht, onthulling, stand. Je ziet het antwoord en het verhaal vóór de spelers, dus houd je telefoon bij je.

- **Buzzervragen**: wie het eerst drukt, zegt het antwoord hardop. Jij tikt op **Goed** of **Fout**.
- **Tik op een speler** om een antwoord goed of af te keuren (ook na de onthulling, en de vorige vraag tot de volgende is onthuld), punten te geven of af te trekken, of iemand uit de quiz te halen.
- **Plaspauze**, **Toon stand** en **Toon code** zetten alles stil tot je verdergaat. Met **Toon code** kan een laatkomer nog meedoen.
- **De stand** komt aan het eind van elke ronde. Na de laatste vraag gaat het meteen naar het podium.
- **Meer**: de clip opnieuw afspelen, naar een andere vraag springen of helemaal opnieuw beginnen.
- Na het podium brengt **Nog een quiz spelen** iedereen terug naar de wachtkamer, met de punten op nul.

Toetsen op de computer: spatie of pijl rechts (verder), P (pauze), R (clip opnieuw), G en X (goed of fout bij de buzzer), F (volledig scherm).

## Zonder quizmaster

Iedereen speelt mee en de quiz loopt vanzelf. Klik op `/tv` op **Speel zonder quizmaster**, met hetzelfde quizmaster-wachtwoord. De afstandsbediening heb je niet nodig. Terug: herlaad `/tv` in de wachtkamer of op het podium en klik op **Speel met quizmaster**. **Zet de tv aan** laat de keuze zoals die was.

- **Beginnen**: wie als eerste binnen was, kiest op de telefoon een quiz. Daarna tikt iedereen op **Ik ben klaar**. Is iedereen klaar, dan telt de tv af.
- **Weetje**: na elk antwoord komt het verhaal achter het nummer op de tv en de telefoons.
- **Pauze**: iedereen heeft rechtsboven een pauzeknop, en iedereen kan weer verder spelen.
- **Stand**: naast de pauzeknop zit een knop die de stand op de tv zet. De klok staat stil tot iemand op **Speel verder** tikt.
- **Stoppen**: in de pauze staat **Stop de quiz**. Iedereen gaat dan terug naar de wachtkamer, met de punten op nul.
- **Buzzervragen**: wie het eerst drukt, typt binnen 30 seconden artiest én titel. Allebei goed is 4 punten, anders kost het er 1.
- **Na het podium** tikt iedereen op **Nog een quiz** om terug te gaan naar de wachtkamer.

## Voor de spelers

Na je naam kies je hoe je op de plaat komt:

- **een getekende kop**: veeg door de platen;
- **Maak een foto**: de camera van je telefoon gaat open;
- **Kies een foto**: pak er een uit je fotobibliotheek.

Het spel knipt je vanzelf uit de foto en zet je op een gekleurde achtergrond. Kies je kleur, en schuif en zoom tot je gezicht goed staat. Liever de foto zoals hij is? Tik op **Hele foto**.

Toch een andere kop of foto? Tik in de wachtkamer op **Andere kop of foto**. Zodra de show begint, kan dat niet meer.

Verbinding kwijt? Open de pagina opnieuw, dan speel je verder met je eigen punten. Moet je je toch opnieuw aanmelden, kies dan dezelfde naam en dezelfde kop of foto uit het rijtje.

### Waar blijven de foto's?

Alleen op de computer waar het spel draait, in `data/fotos/`. Het uitknippen gebeurt op de telefoon zelf, zonder dienst van buiten. De foto's worden verkleind en ontdaan van locatiegegevens voordat ze de telefoon verlaten. Haal je een speler uit de quiz, dan verdwijnt de foto. Alles wissen na afloop: stop het spel (Ctrl+C) en gooi de map `data` weg.

### Vaste koppen voor je eigen familie

Wil je de foto's vooraf klaarzetten? Zet ze in `avatars/`; de bestandsnaam wordt de naam. Ze komen dan in plaats van de getekende koppen, die pas verschijnen als alle foto's gekozen zijn. Git slaat deze map en `data/` over, dus je foto's gaan niet per ongeluk mee naar GitHub.

## Werkt er iets niet?

| Probleem | Oplossing |
|---|---|
| Telefoon kan de pagina niet openen | Zit hij op dezelfde wifi? Sta Node toe in de firewall. Zet een vpn uit. |
| De QR-code wijst naar het verkeerde adres | De terminal toont alle adressen van je computer. Zet het goede in `.env`, bijvoorbeeld `PUBLIC_URL=http://192.168.1.20:2000`, en start opnieuw. |
| `EADDRINUSE` bij het starten | Het spel draait al in een ander venster, of zet `PORT=2010` in `.env`. |
| Wel geluid, maar geen clips (`fout 150` in de console) | De tv-pagina staat open op een ip-adres, zoals `192.168.1.20`. Open hem via de link die op het beginscherm van de tv staat, of via `localhost` op de computer waar het spel draait. De link gebruikt [sslip.io](https://sslip.io), een gratis dienst die een naam vertaalt naar je ip-adres; het spel zelf blijft op je eigen netwerk. Sommige routers blokkeren zulke namen. |
| Clip speelt niet | Het spel schakelt over op een geluidsfragment. Je kunt ook **Speel de clip opnieuw af** proberen, onder **Meer**. |
| Te vaak een fout wachtwoord | Wacht tien minuten, of start het spel opnieuw. |
| Spel afgesloten of vastgelopen | Start opnieuw met `npm start`. Spelers en punten zijn bewaard; de lopende vraag begint opnieuw. |
| Je wilt helemaal opnieuw beginnen | Stop het spel met Ctrl+C en start met `npm run nieuw`. Dat wist de spelers, punten en foto's van de vorige keer. |

## Spelen met mensen buiten je huis

Voor telefoons die niet op je wifi zitten, kun je het spel tijdelijk online zetten met [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/):

1. Kies eigen wachtwoorden in `.env` en zet `TRUST_PROXY=1`. Start het spel.
2. Draai in een tweede terminal `cloudflared tunnel --url http://localhost:2000`.
3. Open de tv op het https-adres dat je krijgt, met `/tv` erachter. De QR-code gebruikt dan vanzelf dat adres.

Een eigen server kan ook: `npm ci && npm start` achter een proxy met https die WebSockets op `/ws` doorlaat, met `TRUST_PROXY=1`. Gewone PHP-hosting is niet genoeg.

## Zelf vragen maken

Elk `.js`-bestand in deze mappen is een hele quiz. Het spel vindt ze vanzelf bij het starten:

| Map | Voor | In git |
|---|---|---|
| `content/packs/` | de quizzen die bij het spel horen | ja |
| `content/community/` | quizzen van anderen, via een pull request | ja |
| `content/custom/` | je eigen quizzen | nee |

Kopieer `content/packs/kerst-2026.js` naar `content/custom/`, pas `name`, `genres`, `decennia` en de vragen aan en start het spel opnieuw. Bovenaan dat bestand staat hoe een vraag eruitziet. Zit er een fout in, dan staat die in de terminal en blijven de andere quizzen speelbaar.

Gebruik je [Claude Code](https://claude.com/claude-code)? Open het in deze map en typ:

- `/eigen-quiz-hulp`: jij kiest de nummers en vragen, Claude zoekt alles op en schrijft het bestand.
- `/eigen-quiz-maken over de jaren 90`: Claude maakt de hele quiz, zonder de antwoorden te verklappen. Je kunt dus zelf meespelen.

Zonder Claude helpt `node dev/quiz.js`: `zoek "toto africa"` geeft het nummer van een fragment, `clip <id>` test een YouTube-clip en `check content/custom/mijn-quiz.js` kijkt je hele quiz na. Die laatste toont ook de antwoorden.

Een quiz is code die op je computer draait. Zet dus alleen bestanden in deze mappen van mensen die je vertrouwt.

- Soorten vragen: `choice`, `cover`, `typed`, `buzzer`, `year`, `order`, `memory`. Met `stake` wordt er eerst ingezet.
- `genres` en `decennia` zijn `'alle'` of een lijst, zoals `['metal']` of `['80', '90']`. Ze staan bij het kiezen onder de naam.
- `jaar: 1984` geeft de vraag de stijl van dat decennium. Verklapt dat iets? Gebruik dan `jaarNa`.
- Gedeelde rondes en spelregels staan in `content/spellen.js`, de bronnen in `content/BRONNEN.md`.
- De muziek bij pauze, stand en code staat in `content/show.js`.

## Een quiz nakijken

Draai `npm run controle` en open `http://localhost:2005/controle`. Met `npm run controle 7-ruimte` wijst de link meteen naar die quiz, en met `npm run controle content/custom/mijn-quiz.js` naar je eigen quiz. Het spel zelf hoeft niet te draaien.

- Speel per vraag de clip of het fragment af, net als op de tv, en daarna de onthulling. Het antwoord blijft verborgen tot je op **Onthulling** klikt. Ook de naam van de vraag zie je dan pas, of als je een oordeel geeft, want die verklapt vaak al iets.
- Bij Zing door speelt **Laatste 4 seconden** alleen het eind, om te horen of het fragment op de goede tel stopt. **Reserve** laat horen wat er klinkt als YouTube uitvalt.
- Kies **Goed** of **Niet goed** en schrijf erbij wat er mis is. Je oordeel blijft in je browser staan. Verandert een vraag, dan moet je die opnieuw nakijken.
- **Kopieer verslag** zet alle opmerkingen op een rij. Na een wijziging in een pakket hoef je alleen de pagina te vernieuwen. Dat geldt ook voor een nieuw pakket, of een pakket waar een fout in zat.

## Demo en testen

- `npm run demo`, dan `http://localhost:2001/demo`: de quiz speelt zichzelf, met tv, afstandsbediening en vier telefoons naast elkaar. Alle decenniumstijlen staan op `http://localhost:2001/stijl`.
- `node dev/robots.js` terwijl het spel draait: drie computerspelers doen mee, handig om te oefenen als quizmaster.
- `npm test`: de automatische tests.

## Licentie

© 2026 Giant Robot. Je mag deze quiz gratis gebruiken, aanpassen en delen, zolang het **niet commercieel** is. Thuis spelen met familie en vrienden mag dus gewoon; verkopen of er betaalde quizavonden mee geven niet. De precieze voorwaarden staan in [LICENSE.md](LICENSE.md) (PolyForm Noncommercial 1.0.0).

De licentie geldt voor ons eigen werk. Muziek, clips, hoezen en geciteerde songteksten zijn van hun eigen makers. De gebruikte software, lettertypes, foto's van texturen (ambientCG, CC0) en het model voor het uitknippen (Google MediaPipe, Apache 2.0) hebben hun eigen licentie.
