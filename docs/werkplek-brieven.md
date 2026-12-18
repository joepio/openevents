# Werkplek: van taak naar controleerbare brief

Dit is een lokale proef met fictieve bezwaren: de uitnodiging voor de hoorzitting en de
beslissing op bezwaar. Geen mail, geen verzending naar een
inwoner en geen verbinding met een echte basisregistratie. De Werkplek werkt ook zonder
de briefproef. De bestaande bezwaarmodule maakt al een **intern bericht** bij het plannen
van de hoorzitting. Dat bericht is niet de hier gemaakte brief en vormt geen verzendbewijs.

## Eén Werkplek, verschillende taken

Open `/werkplek`. De Rust-server serveert de Vite-bundel op dezelfde origin. De kop van
een dossier is een Svelte-component. Authenticatie, de live
stroom, filters, bulkacties, generieke profielvelden en -formulieren blijven in de
bestaande client. Zonder bundel werkt de generieke client nog steeds. De JavaScript-modules
in Wasm en de profielen blijven beslissen over taken en handelingen. Er is geen tweede
procesbackend en de publiekskant van een melding verandert niet.

- Bezwaar: bekijk termijn, gronden en hoorzitting. De taakknop focust het bijbehorende
  bestaande formulier dat de server aanbiedt. De brief staat in het dossier.
- Openbare ruimte: bekijk locatie, lokale beeldbijlagen, beheerder indien bekend en de
  streefdatum. Een ontbrekende beheerder wordt niet afgeleid uit de ligging.
- KCC: voor deze twee typen vraagt de zakenlijst alleen status en team aan, naast de
  gebruikelijke metadata. De detailpagina gebruikt een smalle serverprojectie
  `GET /werkplek/status/{subject}` na de bestaande leescontrole. Dit verandert **niet**
  de rechten op andere API's en vormt geen algemene aanscherping van KCC-profielen.
  De afzonderlijke brief-API controleert ook bij ieder bestand het dossier en het team.

## Brieven voor elke soort zaak

Een bezwaar heeft zijn eigen brieven (uitnodiging en beslissing). Elke andere zaak heeft
brieven na elkaar: "Brief", en zodra die verzonden is "Brief 2", enzovoort. Het team dat de
zaak behandelt (`team` van de zaak) schrijft ze. Bij Sjablonen kies je de soort zaak; de
invulvelden zijn de teksten uit het profiel van die soort (`zaak.<veld>`), plus datum,
gemeente en de ontvanger uit de BRP voor zover de doelbinding van die soort dat vraagt. De
brief gaat naar wie de zaak gaat (`indiener`, `inwoner`, `melder`, `aanvrager` of
`verzoeker`), en die leest hem in Mijn Overheid.

## Zoeken in brieven

`POST /zoeken` vindt ook de tekst van brieven (`type: openevents.brief`). Voor elke vondst
geldt dezelfde controle als voor het openen van de brief: het team vindt de laatste en de
verzonden versie, de indiener alleen de verzonden versie, een ander niets. De woorden staan in
het geheugen en worden bij de eerste zoekopdracht na een start uit de bestanden gelezen. Een
brief van voor deze functie wordt vindbaar zodra er iets aan verandert.

## Bouwen

Gebruik Node 24. Vanuit de repository:

```sh
(cd werkplek && npm ci && npm run check && npm run build)
rustup target add wasm32-wasip1
modules/js-runner/build.sh
cargo build -p openevents-server
cargo test
```

De Dockerfile bouwt de bundel mee. Lokaal leest Rust `werkplek/dist/werkplek.js` vanuit
de werkmap, of het pad in `OPENEVENTS_WERKPLEK_JS`. Voor een gewone lokale server:
`OPENEVENTS_DEV_AUTH=true OPENEVENTS_MODULES=examples/modules OPENEVENTS_JS_RUNNER=modules/js-runner.wasm OPENEVENTS_ADDR=127.0.0.1:8080 target/debug/openevents`.
Gebruik ontwikkeltokens alleen in een afgeschermde lokale omgeving.

Voor de hele proef: zie **DemoStack → stacks/openevents/briefproef/README.md**.
De renderer heeft Python 3.12+, DejaVu Sans, tijdzones en de vastgezette pakketten in
`werkplek/renderer/requirements.txt` nodig. Test hem vanuit die map met
`python3 -m unittest -v`. De smoketest (`cd werkplek && npm test`) verwacht een vers
gevulde proef op 127.0.0.1:18151, Python met python-docx, pdftotext en Chromium
(`npx playwright install chromium` of `CHROMIUM=/pad/naar/chromium`).

## Wat de proef bewijst

1. De server accepteert alleen bezwaren van team bezwaar en een medewerker van dat team met
   schrijftoegang. `OE_BRIEF_SUBJECT` is één proefzaak van de fictieve indiener jan, of `*`
   voor elk bezwaar; dat laatste werkt alleen met `OPENEVENTS_DEV_AUTH=true`. Een uitnodiging
   vereist een geplande hoorzitting, een beslisbrief een geldige beslissing op bezwaar; lezen
   van de historie blijft mogelijk voor dit team. Elke brief heeft eigen versies, akkoord en
   verzending. Vernietigt de rechter een beslissing, dan krijgt de volgende beslissing een
   eigen brief en blijft de eerste staan. De indiener kan alleen de PDF openen die verzonden
   is, via `/mijnoverheid`; een concept of een andere versie geeft 404. De renderer krijgt de brieftekst
   en alleen de waarden van de invulvelden die daarin staan. Naam en adres in de
   voorbeeldbrieven zijn vaste fictieve tekst.
2. De uitnodiging is een geredigeerde brief, geen samenvatting van een formulier.
   Bewerk hem in de Werkplek, of download de DOCX, pas hem aan en upload hem (maximaal
   1 MiB). De renderer maakt **nieuwe** DOCX- en PDF-bestanden uit dezelfde tekst; hij
   opent geen Word of LibreOffice. Koppen, lijsten, vet, cursief, onderstreept en
   regeleinden blijven behouden, andere opmaak vervalt. Tabellen, afbeeldingen,
   hyperlinks en bijgehouden wijzigingen zijn niet ondersteund. Controleer de PDF zelf.
3. De nieuwe versie maakt een eerder akkoord ongeldig. Elke mutatie vermeldt de verwachte
   versie en SHA-256 van het PDF-bestand. Het zaakhoofd moet bij goedkeuring, registratie
   en verzending nog kloppen. De knop voor akkoord verschijnt na het openen van de PDF;
   dit is geen bewijs dat iemand de inhoud ook gelezen heeft.
4. **OpenEvents koppelt het zaakdocument zelf**. Het bewaarde proefjournaal legt het
   eigen zaak-ID, de documentreferentie, PDF-versie, SHA-256 en het koppeltijdstip vast.
   De lokale PDF is de gezaghebbende kopie die de Werkplek toont. Een eventuele
   Documenten API (`OE_BRIEF_DOCUMENTEN`, met een eigen client en documenttype) krijgt
   alleen de goedgekeurde bytes en documentmetadata voor een **opslagkopie**; geen
   zaak-ID, geen Zaken API en geen Open Zaak-configuratie. Zonder deze instelling
   bewaart OpenEvents de PDF en relatie zelf. Bij een onzekere uitkomst van de ingestelde
   opslagkopie wordt niet automatisch opnieuw geschreven of alsnog gekoppeld. Controleer
   eerst wat de opslag heeft ontvangen.
5. Alleen de aparte verzendsimulator kan voor dit dossier, deze versie, dit proefpostvak
   en deze PDF-hash een passende bevestiging leveren. Het afgeschermde briefverloop
   bewaart eventtypen en feiten, geen gerenderde zinnen. Het lokale titelregister
   (`tijdlijn.ts`) en profieltitels verzorgen de labels. Het detail vermeldt de
   initiator uit de geauthenticeerde handeling, de afzonderlijke simulatieservice,
   het proefpostvak van dat moment, het tijdstip waarop de bevestiging is ontvangen,
   de documentreferentie en de versie. Een nieuw concept verandert die historie niet.
   De demo laat maar één bevestigde verzending toe. Ook na een nieuw concept opent
   **Bekijk brief** de oorspronkelijke goedgekeurde PDF.

## Briefeditor en sjablonen

De editor is een los onderdeel in drie lagen, zodat hij later buiten OpenEvents kan staan:

| Laag | Waar | Weet van |
|---|---|---|
| Editor (TipTap, MIT) | `werkplek/src/briefeditor` | alleen een documentboom en een lijst velden |
| Sjablonen | `openevents.sjabloon` in het basisprofiel, scherm in `werkplek/src/sjablonen` | team, zaaktype, geschiedenis |
| Export | `werkplek/renderer` | een documentboom en waarden; geen zaken, geen opslag |

Het contract ertussen is JSON (de documentboom van TipTap/ProseMirror), met een invulveld
als `{"type":"veld","attrs":{"naam":"besluit"}}`. Het sjabloon en het concept bewaren de
naam van het veld, niet de waarde. De server vult de waarde in bij elke nieuwe versie,
uit de zaak zelf. Een onbekend of leeg veld geeft een fout met de naam van het veld; er
komt dus geen brief met een gat. Een termijn houdt de datum die in de zaak staat.

Een sjabloon is een gewone resource: opslaan is een event (`openevents.sjabloon.aangemaakt`
en `.gewijzigd`), dus rechten, geschiedenis en gelijktijdig wijzigen werken zoals overal.
Medewerkers lezen sjablonen, alleen het eigen team wijzigt ze. Het veld `brief` zegt voor
welke brief een sjabloon is (`uitnodiging` als het leeg is, of `beslissing`). De velden over
de beslissing (uitkomst, motivering, oordeel per grond, nieuw besluit) komen uit het besluit
zelf en zijn er alleen in een beslisbrief. Een brief onthoudt van welk
sjabloon en welke revisie hij komt, en verandert niet mee als het sjabloon verandert.

De editor biedt precies de opmaak die de renderer kan schrijven en teruglezen. Niet
opgeslagen tekst blijft in het geheugen van het tabblad staan, niet in browseropslag.

Een huisstijl is ook data (`crates/openevents-server/src/huisstijlen.json`): kleuren,
lettertype, plaats van het briefhoofd, contactregel en een logo uit eenvoudige vormen. De
editor tekent hem met HTML, CSS en SVG, de renderer in PDF en DOCX. De gemeenten zijn
verzonnen. Een brief bewaart de gekozen huisstijl per versie; wisselen vraagt dus opnieuw
akkoord. Kop en voet komen altijd uit de huisstijl en worden niet uit een upload gelezen.

Grenzen: alleen velden voor bezwaar (`VELDEN` in `brieven.rs`), nog geen voorwaardelijke
tekstblokken, gedeelde bouwstenen, scherm om huisstijlen te beheren, tabellen en afbeeldingen, en geen
import van bestaande SmartDocuments-sjablonen. Brieven zelf staan nog in het proefjournaal,
sjablonen in het register.

Hele zaken van begin tot eind staan in [e2e.md](e2e.md). Losse test: `node smoke-editor.mjs` in `werkplek`, op een verse proef en in plaats van
`npm test`, want beide maken de eerste brief.

## Grenzen en vervolg

De lokale opslag onder `OPENEVENTS_DATA/briefproef` is een afzonderlijk proefjournaal,
niet de eventstore, geen DMS en niet opgenomen in registerback-ups of het bewaarbeleid.
Gebruik één proces en uitsluitend synthetische gegevens. Geen garantie op
exactly-once of rechtsgeldige bekendmaking. De testdienst controleert niet het volledige
Documenten API-contract. Voor inzet buiten deze proef zijn onder meer geteste scopes
voor het optionele opslagdoel, versiebeheer van sjablonen, behandeltoewijzing,
toegankelijke documenten, bewaartermijnen, herstel bij gedeeltelijke fouten en een
geauthenticeerd verzendbewijs nodig. Bestaande, onafhankelijke Open Zaak-imports en
notificaties zijn niet gewijzigd.
