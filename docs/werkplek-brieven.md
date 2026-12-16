# Werkplek: van taak naar controleerbare brief

Dit is een lokale proef voor één fictief bezwaar. Geen mail, geen verzending naar een
inwoner en geen verbinding met een echte basisregistratie. De Werkplek werkt ook zonder
de briefproef. De bestaande bezwaarmodule maakt al een **intern bericht** bij het plannen
van de hoorzitting. Dat bericht is niet de hier gemaakte brief en vormt geen verzendbewijs.

## Eén Werkplek, verschillende taken

Open `/werkplek`. De Rust-server serveert de Vite-bundel op dezelfde origin. De gedeelde
werkvoorraad en de kop van een dossier zijn Svelte-componenten. Authenticatie, de live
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

1. De server accepteert alleen de expliciet ingestelde proefzaak, de fictieve indiener,
   team bezwaar en een medewerker van dat team met schrijftoegang. Nieuwe briefhandelingen
   vereisen een geplande hoorzitting; lezen van de historie blijft mogelijk voor dit team. De renderer krijgt alleen besluitnummer, datum en locatie.
   Naam en adres in `werkplek/renderer/uitnodiging.txt` zijn vaste fictieve voorbeeldtekst.
2. De uitnodiging is een geredigeerde brief, geen samenvatting van een formulier.
   Bewerk het DOCX-bestand lokaal. Een upload (maximaal 1 MiB) wordt als alinea's
   ingelezen. De renderer maakt **nieuwe** DOCX- en PDF-bestanden uit dezelfde tekst;
   hij opent geen Word of LibreOffice en behoudt geen eigen opmaak. Tabellen, afbeeldingen,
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

## Grenzen en vervolg

De lokale opslag onder `OPENEVENTS_DATA/briefproef` is een afzonderlijk proefjournaal,
niet de eventstore, geen DMS en niet opgenomen in registerback-ups of het bewaarbeleid.
Gebruik één proces, één testzaak en uitsluitend synthetische gegevens. Geen garantie op
exactly-once of rechtsgeldige bekendmaking. De testdienst controleert niet het volledige
Documenten API-contract. Voor inzet buiten deze proef zijn onder meer geteste scopes
voor het optionele opslagdoel, versiebeheer van sjablonen, behandeltoewijzing,
toegankelijke documenten, bewaartermijnen, herstel bij gedeeltelijke fouten en een
geauthenticeerd verzendbewijs nodig. Bestaande, onafhankelijke Open Zaak-imports en
notificaties zijn niet gewijzigd.
