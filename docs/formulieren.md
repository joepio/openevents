# Formulieren API op OpenEvents

OpenEvents biedt de Formulieren API uit het VNG API Lab (`apis/rest/formulieren/next.yaml`, branch `formulieren-opzet`, lab issue #70) aan op `/formulieren/api/v1`, met een invulpagina op `/formulieren`. Het doel is de lab-spec in een draaiende app te proberen. Het lab blijft de standaard; dit is één implementatie.

## Hoe het past

| Lab | OpenEvents |
| --- | --- |
| Formulierdefinitie | een blok `formulier` bij een handeling in het profiel (`id`, `versie`, `titel`, `toelichting`, `weergaven`) |
| gegevensschema | de `input` van die handeling, ongewijzigd. Wat de module checkt en wat het formulier vraagt, is één schema |
| Weergave | letterlijk het lab-formaat, in het profiel naast de handeling |
| Inzending (concept) | een resource van type `openevents.inzending` (basisprofiel), alleen zichtbaar voor de invuller |
| Indienen | de handeling zelf, met de antwoorden als data. De module beslist; een weigering komt terug als 422 |
| `context`, `taak` | de zaak waarop de handeling gaat en de taak die de module erbij open had staan |
| `resultaat` | de zaak (urn) die de handeling maakte of wijzigde |

Eén extra veld zit niet in het lab: `onderwerp` in het profielblok. `nieuw` maakt bij indienen een nieuwe zaak, `context` vraagt een bestaande zaak (`context.urn` verplicht). De lijst `/formulieren` geeft ook `handeling` mee, zodat een app een taak met een formulier kan verbinden.

Voorbeelden:

- `verhuizing` (module verhuizing): huidig adres vast uit de BRP, nieuw adres opzoeken in de BAG (moet erin staan), verhuisdatum, inwonend met hoofdbewoner (if/then), partner en kinderen uit de BRP als vaste lijst met een vinkje, contactgegevens.
- `parkeervergunning` (module parkeren): adres vast uit de BRP, kenteken uit de RDW als er één auto op uw naam staat (aanpasbaar; `ab123c` wordt `AB-123-C`), contactgegevens.
- `wmo-melding` (module wmo): naam en adres vast uit de BRP, voor mezelf of voor iemand anders (met een adres dat buiten de gemeente mag liggen), hulpvraag, een stap Vervoer met `tonenAls`, mantelzorger bij "Ja", contactgegevens.
- `wmo-persoonlijk-plan`: bij een zaak; rondt de taak van de inwoner af.

Demodata (het gezin Jansen, Els met een leaseauto, Karel, adressen met huisletters en toevoegingen): `examples/modules/basisregistraties/demo.sh`.

## Voorinvullen

Het lab noemt twee opties (open punt 3). Hier is gekozen voor: de dienst vult het concept. Het `formulier`-blok noemt een vraag van de module (`"voorinvullen": "voorinvullen"`). Bij `POST /inzendingen` krijgt die vraag `{ formulier, context }` en antwoordt `{ antwoorden, bronnen }`, met per JSON Pointer een bron (`BRP`, `RDW`, `eerder ingevuld`) en of het gegeven `wijzigbaar` is. De module kijkt met haar eigen rechten in de basisregistraties, dus de regels voor wat voorgevuld mag worden staan op één plek. Contactgegevens (`/contact`) komen uit de laatste inzending van dezelfde invuller, voor elk formulier.

De inzending krijgt `voorinvulling` (OpenEvents-uitbreiding). Een gegeven dat niet wijzigbaar is, zet de server na elke wijziging terug: wat een client ook stuurt, het huidige adres blijft het BRP-adres. `vasteLijst` op een lijst betekent: items niet toevoegen of weghalen (wel het vinkje per item).

## Adressen

Het formulier zoekt een adres op met `GET /formulieren/api/v1/adressen?postcode=&huisnummer=` (OpenEvents-uitbreiding; de vraag `adres` van de module basisregistraties, in het echt de PDOK Locatieserver of de BAG API). De invulpagina kent `invoer: "adres"` voor een gegeven in de vorm van de bouwsteen Adres (`postcode`, `huisnummer`, `huisletter`, `huisnummertoevoeging`, `straat`, `woonplaats`, `nummeraanduiding`):

- postcode wordt genormaliseerd (`1236 ef` wordt `1236EF`);
- één treffer vult straat en woonplaats aan; meer treffers (huisletters, toevoegingen) geven een keuze;
- niets gevonden: als het gegevensschema `nummeraanduiding` verplicht stelt (verhuizen kan alleen naar een BAG-adres), een melding; anders mag de invuller straat en woonplaats zelf invullen (een moeder in een andere gemeente);
- het opzoeken ververst alleen het deel onder de velden, zodat wie typt niet uit een veld valt.

## Endpoints

- `GET /formulieren`, `GET /formulieren/{id}?versie=`: openbaar.
- `POST /inzendingen`: concept, of meteen `status: ingediend`.
- `GET /inzendingen?status=&context=&formulier=`: alleen eigen inzendingen.
- `GET /inzendingen/{uuid}`, `PATCH /inzendingen/{uuid}`: merge patch op `antwoorden`; `status: ingediend` dient in. Ingediend is definitief (409). Andermans inzending is 404.

Fouten zijn problem+json met `invalidParams`; `name` is het pad van het gegeven met punten (`vervoer.hulpmiddel`), ook voor een ontbrekend verplicht gegeven. `code` is het JSON Schema-woord dat faalde (`required`, `type`, `enum`, `pattern`, `minLength`, `maxLength`, `minimum`, `maximum`, `format`, `minItems`, `maxItems`) of `geweigerd` als de module weigert; `reason` is een Nederlandse zin die een formulier zo kan tonen. Die codes gelden in heel OpenEvents, niet alleen hier.

Test `weergaven_dekken_het_gegevensschema` controleert elk formulier: elk element en elke `tonenAls` wijst naar een bestaand gegeven, en elk verplicht gegeven (ook via if/then) heeft een element.

## De invulpagina

`/formulieren` (inloggen als op `/mijnoverheid`, of een inwoner-persona in dev-modus) toont: wat de gemeente vraagt (open taken met een formulier), concepten, formulieren om te starten en wat al is ingediend. Het invullen volgt alleen de definitie: stappen, vragen, `tonenAls` (een kleine JSON Schema-check van ongeveer 25 regels), `keuzeLabels`, herhaalde vragen, verplicht-markering uit `required` en actieve if/then. Elke stap bewaart het concept. Bij indienen worden verborgen antwoorden gewist en komen fouten bij de vraag te staan, op de stap waar ze horen.

Test: `cargo test -p openevents-server --test formulieren` en `e2e/formulieren.cjs` (Playwright).

## Bevindingen voor het lab

De spec-kant hiervan wordt verwerkt in lab PR #72 (branch `formulieren-opzet`). Wat OpenEvents zelf kon doen, is gedaan: foutcodes en de naam van het gegeven (punt 3), en de samenhangcheck tussen gegevensschema en weergave (punt 2). De rest volgt zodra de spec er is.

Wat werkte zonder iets te verzinnen:

1. **Gegevensschema als bron.** De `input` van een bestaande handeling was direct een bruikbaar gegevensschema, if/then inbegrepen. De scheiding schema en weergave hield stand: de weergave hoefde niets over validatie te weten.
2. **`tonenAls` als stukje JSON Schema** was klein te bouwen en genoeg voor alle gevallen in de Wmo-melding.
3. **`keuzeLabels`** houdt waarden stabiel en labels leesbaar.

Wat de spec nog moet zeggen:

1. **Wie wist verborgen gegevens?** De spec zegt dat verborgen gegevens niet worden ingediend, maar de server kent de gebruikte weergave niet. Hier doet de client het. Voorstel: dat expliciet bij de client leggen, en de server alleen laten valideren.
2. **Dubbele voorwaarden.** "Vervoer is verplicht als vervoer is aangevinkt" staat in het gegevensschema (if/then) en nog eens als `tonenAls` in de weergave. Dat kan uit elkaar gaan lopen. Een check in de conformancetest zou helpen: elk gegeven dat via if/then verplicht wordt, moet in die situatie zichtbaar zijn.
3. **Foutnamen.** JSON Schema-validators melden een ontbrekend gegeven bij de ouder (`""` met "vervoer is required"). Voorstel: `invalidParams.name` is altijd het gegeven dat het betreft, en een vaste lijst `code`s (`required`, `type`, `enum`, `minLength`, ...) zodat de renderer zelf een Nederlandse tekst kiest.
4. **Verplicht tonen** vraagt dat de renderer if/then op de huidige antwoorden evalueert. Dat is te doen, maar de spec kan het noemen.
5. **Formulier bij een zaak.** Sommige formulieren horen bij een bestaande zaak (persoonlijk plan, aanvullende gegevens). De definitie kan dat nu niet zeggen; hier is `onderwerp: context` een eigen uitbreiding. Voorstel: een veld in de definitie dat `context` verplicht maakt.
6. **Verschillende invullers.** De Wmo-melding heeft een gegeven `namens` dat alleen het KCC invult. Hier is het uit het gegevensschema voor inwoners gehaald. Als een weergave `kcc` andere gegevens vraagt dan `inwoner`, is dan het gegevensschema per weergave anders, of is het een tweede formulier?
7. **Versies en concepten.** Wat gebeurt met een concept als er een nieuwe versie van het formulier komt? Hier is er steeds één versie.
8. **Voorinvullen** is hier gebouwd als "de dienst vult het concept" (lab open punt 3). Dat werkt goed, maar de spec mist dan nog: hoe de inzending laat zien waar een gegeven vandaan komt en of het mag veranderen (hier `voorinvulling` met `bron` en `wijzigbaar`), en dat de server een niet-wijzigbaar gegeven bewaakt. Zonder dat kan een renderer een BRP-adres niet als vast tonen.
9. **Bouwsteen Adres.** Bijna elk formulier vraagt een adres. Voorstel: een bouwsteen `Adres` naast `Contactgegevens`, met de namen uit de BAG (postcode, huisnummer, huisletter, huisnummertoevoeging, nummeraanduiding) en `invoer: "adres"` als hint, en in de service-beschrijving hoe opzoeken werkt (welke API, wat bij geen of meer treffers). Of het adres in de BAG moet staan, is gewoon `required: ["nummeraanduiding"]` in het gegevensschema.
10. **Tekst per item.** In een vaste lijst ("Mira Jansen, verhuist mee") moet het label uit de gegevens komen. Nu staat de naam als alleen-lezen vraag in het item. Een label met een pointer (`label: { gegeven: "/naam" }`) zou netter zijn.
11. **Relatieve datums.** "Vanaf vier weken voor tot vijf dagen na vandaag" kan JSON Schema niet zeggen. Hier beslist de module bij indienen. De spec kan zeggen dat zulke regels bij de dienst horen en dat de weigering als 422 terugkomt (dat doet het hier).
12. **Een enkel vinkje.** Voor een boolean als vinkje is `invoer: "vinkje"` gebruikt; die waarde staat nog niet in de lijst van het lab.
13. **Bijlagen** (invoer `bestand`) zijn nog niet gebouwd: OpenEvents heeft geen documentopslag. Volgens de lab-keuze wordt dat een verwijzing naar de Documenten API.
