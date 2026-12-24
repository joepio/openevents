# Modules

Een module is een klein, open pakket met de logica van één domein: bezwaar, melden openbare ruimte, Wmo-hulpmiddelen, een parkeervergunning. Modules zijn de commandkant van de [CQRS-architectuur](architectuur.md#cqrs-openevents-is-de-leeskant). Ze beslissen wat er mag gebeuren en schrijven daarvoor events naar OpenEvents. OpenEvents zelf blijft de leeskant.

## Wat er nu werkt (december 2026)

Vierentwintig modules draaien, elk met scenariotests. Ze wijken op een paar punten af van het ontwerp verderop; dit is wat er nu is.

| Module | Profiel | Wat erin zit |
|---|---|---|
| `bezwaar` | `nl.vng.bezwaar` | Awb: termijnen, herstel verzuim, horen, verdagen, meerdere besluiten per zaak, dwangsom, vernietiging en nieuw besluit |
| `betaling` | `nl.vng.betalingen` | betaalverzoek, voldaan, verlopen, geannuleerd, terugbetaald; andere modules vragen erom met een handeling |
| `basisregistraties` | `nl.vng.basisregistraties` | persoon, adres, voertuig (alleen een profiel, geen haken): wat andere modules lezen en verhuizing schrijft |
| `paspoort` | `nl.vng.reisdocumenten` | aanvraag, leges via betaling, afspraak, vingerafdrukken, productie, uitreiken, vermissing |
| `openbareruimte` | `nl.vng.openbareruimte` | melding: dubbel binnen 25 m koppelen, team uit gebied, termijn in werkdagen, beheerder per plek (ProRail, Rijkswaterstaat: meteen door), heropenen, cijfer, melders zonder account (e-mail) |
| `verhuizing` | `nl.vng.verhuizing` | toestemming hoofdbewoner, adresonderzoek bij meer dan 6 bewoners, schrijft in basisregistraties |
| `parkeren` | `nl.vng.parkeren` | vergunning met wachtlijst, maximum per adres, naar rato, verlengen, opzeggen met teruggave, vervalt bij verhuizing (reageert op de verhuizingmodule) |
| `omgevingsvergunning` | `nl.vng.omgevingsvergunning` | regulier en uitgebreid, aanvulling met opschorting, adviezen, zienswijzen, besluit, buiten behandeling; sinds 0.2.0 intake en aanvullingen uit het Omgevingsloket (alleen nieuwe bijlagen, signaal na afsluiten), legesverordening als data met versies en vraag `leges`, vast advies bij een rijksmonument, extern advies via de samenwerkingsruimte met melding bij ontvangst, vier ogen, publicatie met inzage die vanzelf sluit, controle door toezicht na verlening; sinds 0.3.0 de handelingen voor de [DSO-koppeling](dso.md) (actieverzoek uitgezet, advies duiden, kennisgeving aangeleverd, doorsturen) |
| `toezicht` | `nl.vng.toezicht` | controle bij een vergunning, melding of als hercontrole; vraag `voorbereiding` (wat is er bekend over het object); checklist met verplichte onderwerpen; offline vastleggen (eigen subject, `vastgelegdOp`); foto's met tijd en plek; overtredingen met LHSO-indeling en meerdere overtreders; aanwijzing ter plekke met vanzelf een hercontrole; controlerapport dat de toezichthouder ondertekent |
| `handhaving` | `nl.vng.handhaving` | handhavingszaak uit een controle: LHSO-interventievoorstel (vraag `interventie`), prioriteren, voornemen per overtreder met zienswijzen, last onder dwangsom met vier ogen en mandaat, begunstigingstermijn met signaal en verlenging, hercontrole via toezicht, verbeurde dwangsom per overtreder via betaling tot het maximum, legalisatie met een vergunning |
| `wmo` | `nl.vng.wmo` | melding, onderzoek binnen 6 weken, verslag, aanvraag, beschikking binnen 2 weken, zorg in natura of pgb, aanbieder start en stopt, herindicatie |
| `woo` | `nl.vng.woo` | verzoek, beoordeling per document, zienswijze van derden met opschorting, verdagen, besluit en openbare publicatie |
| `kwijtschelding` | `nl.vng.kwijtschelding` | verzoek per aanslag, geautomatiseerde toets (Inlichtingenbureau), betalingscapaciteit en vermogen, aanvullen met hersteltermijn, invordering stil tijdens behandeling, restant via betaling; de dienst (blueprint en doelbindingen) staat in [diensten/kwijtschelding](../diensten/kwijtschelding/) |
| `gpk` | `nl.vng.gpk` | gehandicaptenparkeerkaart: vraag `check`, aanvraag met afspraak bij de keuringsarts, eerst betalen (onbetaald vervalt), keuringsarts geeft alleen de uitslag door (invoer dicht) en het besluit volgt die, kaart aan de balie, geldige keuring hergebruiken, instellingskaart met vier ogen (`voorgesteldDoor <> actor()`), BOA ziet alleen de kaart, feedback; de dienst met privacyoverzicht staat in [diensten/gpk](../diensten/gpk/) |
| `toetsen` | `nl.vng.toetsen` | gedeeld: een toets (Bibob, staatssteun, financieel) door een ander team, met taak, akkoord of niet-akkoord met toelichting; de vragende module reageert op de uitkomst |
| `uitbetaling` | `nl.vng.uitbetalingen` | gedeeld: betaalopdracht aan een inwoner of organisatie, uitgevoerd door team financiën; rekeningnummer alleen zichtbaar voor financiën |
| `subsidie` | `nl.vng.subsidie` | subsidie voor een activiteit door een organisatie: vraag `quickscan`, ontvankelijkheid met plafond, toetsen via `toetsen`, mandaat met vier ogen of college, voorschot via `uitbetaling`, wijziging, verantwoording na de activiteit, vaststelling met restant of terugvordering via `betaling`; de dienst staat in [diensten/subsidie](../diensten/subsidie/) |
| `vroegsignalering` | `nl.vng.vroegsignalering` | signalen over betaalachterstanden bundelen, contactvorm uit het afwegingskader (vraag `route`), drie werkdagen bij dreiging, aanbod aannemen start `schuldhulp` |
| `schuldhulp` | `nl.vng.schuldhulp` | van gesprek tot nazorg: budgetplan, besluit, saldo-opgave door schuldeisers, verdeling met preferente schulden (vraag `verdeling`), dwangakkoord, uitdelen |
| `evenementen` | `nl.vng.evenementen` | vraag `check` en openbare `kalender`, melding of vergunning, risicoscan A/B/C, gelijktijdig advies van politie, brandweer, GHOR en verkeer met vertrouwelijk deel, burgemeester, schouw, evaluatie |
| `bijstand` | `nl.vng.bijstand` | zoektermijn, voorschot, vier ogen, maandbetaling via `uitbetaling` met inkomsten en kostendelersnorm (vraag `berekening`), herrekenen van oude maanden, terugvordering, boete, maatregel, opschorten, heronderzoek |
| `klachten` | `nl.vng.klachten` | Awb hoofdstuk 9: eerst bellen, onpartijdige behandelaar, reactie en horen, verdagen, verbetering als taak, vraag `jaarverslag` |
| `burgerlijkestand` | `nl.vng.burgerlijkestand` | trouwen, partnerschap en omzetting: twee handtekeningen, wachttijd, vrije tijden (vraag `tijden`), geen dubbele boekingen, getuigen, voltrekking schrijft in basisregistraties |
| `leerplicht` | `nl.vng.leerplicht` | verzuim per leerling van melding tot nazorg, hulp voor straf, Halt of proces-verbaal; verlof door directeur of leerplichtambtenaar |
| `jeugdhulp` | `nl.vng.jeugdhulp` | hulpvraag of verwijzing, onderzoek en besluit; tekenen en meelezen naar leeftijd, eigen verhaal per ouder, plan voor achttien |
| `leerlingenvervoer` | `nl.vng.leerlingenvervoer` | recht en vorm van vervoer (vraag `advies`), schema per dagdeel met twee adressen, ritlijst, kilometers declareren, schorsen |
| `inburgering` | `nl.vng.inburgering` | aanmelding, intake, plan binnen tien weken, drie routes, uren en examens, boete pas na waarschuwing en door twee mensen |
| `minima` | `nl.vng.minima` | inkomenstoeslag en bijzondere bijstand (vraag `berekening`), ook uit eigen beweging voor wie al jaren bijstand heeft |
| `urgentie` | `nl.vng.urgentie` | voorrang op een woning: wijzer, leges, commissieadvies, verklaring, afgeschermd dossier na geweld |
| `horeca` | `nl.vng.horeca` | alcoholvergunning met toetsen door politie en Bibob, leidinggevenden, schorsen, ontheffing voor een feest |
| `woz` | `nl.vng.woz` | aanslag, betalen in termijnen, bezwaar met hertaxatie en verrekening |
| `geboorte` | `nl.vng.geboorte` | erkennen, verklaring van de verloskundige, aangifte, naamkeuze, inschrijven in de demo-BRP |
| `begraven` | `nl.vng.begraven` | aangifte van overlijden, verlof, uitvaart boeken, grafrecht uitgeven, verlengen en overschrijven |
| `afval` | `nl.vng.afval` | grofvuil op afspraak, afvalpas, bezoek aan de milieustraat |
| `schade` | `nl.vng.schade` | schadeclaim met eerdere meldingen van die plek, beheerder, verzekeraar, voorstel en uitbetaling |
| `avgverzoek` | `nl.vng.avgverzoek` | inzage, correctie en wissen, met een deelvraag per afdeling |

De laatste negentien hebben elk een map in [diensten/](../diensten/) met blueprint, doelbindingen en juridische bronnen. Wat gemeenten in uitvragen voor deze processen vragen, staat in [domein-eisen.md](domein-eisen.md).

Een module is een map:

```
examples/modules/<module>/
  module.json     # id, versie, welke profielen ze schrijft, waarop ze reageert, welke vragen ze beantwoordt
  profiel.json    # het contract: typen, wie welke handeling mag (rule), wat erin moet (input)
  module.js       # het gedrag: haken
  tests/*.json    # scenario's: gegeven, stappen, verwacht
```

**Het profiel is het contract, de module het gedrag.** Een handeling in het profiel heeft een `rule` (CQL2 op de huidige stand, met `actor()`), een `input` (JSON Schema van wat de client meestuurt) en `module` (wie beslist). OpenEvents controleert rule en input voordat de module iets ziet. Wat de module teruggeeft, wordt op haar eigen gezag geschreven (`trust`): een client kan de commits van een modulehandeling niet zelf meesturen.

**Haken.** Elk krijgt JSON en geeft JSON.

| Haak | Wanneer | Geeft |
|---|---|---|
| `verwerk(i)` | een handeling van deze module komt binnen via `POST /events` | `klaar([...commits])` of `weiger("reden")` (422 `geweigerd`) |
| `reageer(i)` | een handeling waarop de module reageert, is opgeslagen (ook van andere modules) | `{ handelingen: [...] }`, ingediend als de module |
| `wekker(i)` | een wekker van de module gaat af | `{ handelingen: [...] }` |
| `mogelijk(i)` | `GET /handelingen`: welke handelingen kunnen nu, gezien de stand | lijst met typen |
| `vraag(i)` | `POST /modules/{id}/vragen/{naam}`: een vraag zonder iets te veranderen | elk JSON-antwoord |

**Basisprofiel.** Elke module schrijft zonder eigen typen in `openevents.basis`: `openevents.wekker` (termijnen als resources, zichtbaar en in de audit trail), `openevents.bericht` (berichten aan een persoon, een team of `mailto:`) en `openevents.taak` (werkvoorraad: voor wie of welk team, met de handeling die de taak afrondt).

**Standaardbibliotheek (prelude).** Elke module krijgt dezelfde hulpfuncties: `tijd` (dagen, weken, maanden, werkdagen met Nederlandse feestdagen, termijnen, leesbare datums), `tijd.leeftijd`, `brp.persoon/ouders`, `euro`, `maak`/`wijzig`/`verwijder`, `wekkers.zet/verzet/annuleer`, `bericht`/`verstuur`, `taak.open/klaar/vervalt`, `stand(subject)` en `query(type, filter)` (lezen met de rechten van de module), `afstand` (haversine; CQL2 heeft hier nog geen ruimtelijke operatoren), `weiger`, `klaar`.

**Samenwerken tussen modules gaat via handelingen.** Paspoort vraagt een betaling met `nl.vng.betalingen.betaling.gevraagd` en reageert op `voldaan`. Parkeren reageert op `nl.vng.verhuizing.verhuizing.verwerkt`. Bezwaar leest het besluit van een andere zaak met `stand()`. Er is per handeling precies één module die beslist.

**Vragen.** `POST /modules/openbareruimte/vragen/voorstel` met een plek en een omschrijving geeft de categorie, wie erover gaat, het team, de streefdatum en of het er al gemeld is. Dezelfde code die bij het melden beslist, beantwoordt dus ook de vraag vooraf: een formulier of portaal hoeft de regels niet na te bouwen. Een vraag draait met de rechten van de module; de module geeft alleen terug wat de vrager mag weten.

**Generieke apps.** `GET /handelingen?subject=...` geeft de handelingen die de vrager nu kan doen, met titel en invoerschema; `?profile=...` wat hij kan starten. Een portaal of werkvoorraad bouwt daar knoppen en formulieren van zonder code per domein. De meld-app [ontola/melden](https://github.com/ontola/melden) doet dat voor heropenen, intrekken en een cijfer geven.

**Werkplek.** `/werkplek` is één werkplek voor medewerkers over alle modules: één lijst met zaken en de open taken erin, een zaak met gegevens, onderdelen (besluiten, adviezen, berichten), termijnen en wat er gebeurde, en de handelingen die nu kunnen met formulieren uit het invoerschema (ook lijsten van regels en geneste onderdelen). De handeling van een open taak staat bovenaan open. Onder "Nieuw" staat wat de medewerker kan starten (de KCC'er een melding namens een beller). Er staat geen code per domein in.

De lijst met zaken heeft een rij per zaak, met de open taken. Mijn werk, Mijn team, Nog niet opgepakt en Alle zaken zijn keuzes uit die ene lijst; lijst en kaart volgen dezelfde filters. Hij doet wat ZAC, Camunda Tasklist en Signalen ook doen: taken oppakken, toewijzen aan een collega, teruggeven en een prioriteit geven (handelingen van het basisprofiel `openevents.taak.opgepakt/toegewezen/teruggegeven/geprioriteerd`, dus voor elke module), filteren op soort, prioriteit en deadline, zoeken vanuit de bovenbalk (ook in notities, berichten, besluiten en brieven bij de zaak, met `POST /zoeken`), sorteren, opgeslagen weergaven, en bulkacties: kies zaken en dan een handeling die op al die zaken of hun taken kan (prioriteit, toewijzen, doorsturen, inplannen). Elke zaak heeft dezelfde pagina: de gegevens en een tijdlijn, en rechts wat er te doen is. Een taak toont daar de termijn, de behandelaar en het formulier van haar `handeling`; de andere handelingen staan eronder en zijn te doorzoeken. Mag iemand gegevens van de zaak aanpassen, dan staat er een knop bij de gegevens. Dat regelt het profiel: een handeling zonder `module`, met een commit `op: "update"` op het zaaktype, zegt in `input` en `fields` welke velden en in `rule` wie (zie `…melding.gecorrigeerd` in de module openbareruimte). Laat velden weg waar een termijn, team of besluit van afhangt. Alleen wat verandert gaat mee, en de tijdlijn toont oud en nieuw. Bij elk moment in de tijdlijn staat onder "Data" het hele event, zoals `GET /subjects/{s}/audit` het aan deze lezer geeft. De volgende stap is de `handeling` van de open taak van het team; een module houdt die bij als de zaak verder gaat. Is een ander aan zet, laat `handeling` dan weg en zeg in `toelichting` waarop het team wacht. Heeft een zaak een plek (een GeoJSON-punt, of `lon` en `lat`), dan staat die op een kaart, en onder Zaken staan ze samen op de kaart (MapLibre met de BRT-A van PDOK; PDOK ziet welk gebied iemand bekijkt, niet welke zaak). Een zaak met alleen een adres toont de plek van dat adres, bij benadering (niet op de kaart onder Zaken). Vraagt een formulier om `lon` en `lat`, dan kies je de plek met een adres uit de BAG of met een klik op de kaart; staat er een `adres` in, dan vult dat zich mee. De adressen komen van de PDOK Locatieserver, via `GET /werkplek/adres` (met `q`, of `lon` en `lat`), zodat PDOK geen medewerker ziet; `OPENEVENTS_LOCATIESERVER` wijst een andere aan. Brieven kan het behandelende team bij elke soort zaak schrijven (zie [werkplek-brieven.md](werkplek-brieven.md)). In de tijdlijn staat alles: handelingen, berichten, besluiten, brieven, raadplegingen en interne notities (`openevents.notitie`, niet voor de inwoner). Documenten (`openevents.document` in het basisprofiel) hangen aan de zaak: een medewerker voegt ze toe of sleept ze erop, het bestand gaat met het File Upload-patroon uit het API Lab naar de opslag (zie [bestanden](beheer.md#bestanden-en-s3)) en, als die is ingesteld, ook naar de Documenten API; ze zijn intern, zoals een notitie, en wie een document toevoegde kan het weer weghalen (de tijdlijn houdt het bij). De pagina volgt de eventstroom en ververst zelf, behalve als iemand iets aan het invullen is. Managementinformatie en afwezigheid staan onder Overzicht (zie hieronder). Nog niet: toegangsverzoeken.

Een handeling zonder module mag nu ook gewoon formuliergegevens sturen (zonder `commits`): de server maakt er de commit van volgens de commit-spec van de handeling (update als het onderwerp bestaat, anders create). Zo zijn alle handelingen voor een app hetzelfde. `e2e/werkplek.cjs` loopt meldingen, KCC, Woo, oppakken, filters, bulk, notities en live bijwerken door in een echte browser.

**Koppelingen.** `/signals/v1/public` is de publieke API van Signalen (categorieen, melding doen, status) op de module `openbareruimte`, zodat het meldformulier van Signalen naar OpenEvents kan melden. Bijlagen en de interne Signalen-API nog niet.

**Scenariotests.** `cargo test -p openevents-server --test scenarios` speelt alle `examples/modules/*/tests/*.json` af (`SCENARIO=woo` voor een deel). Een stap is een handeling (`door`, `doe`, `subject`, `data`, `verwacht`: ok, geweigerd, verboden, ongeldig), een klok (`nu`, `wekkers`), of een controle (`stand` met `bevat`/`zonder`/onzichtbaar, `query` met `aantal`/`bevat`, `handelingen` met `wel`/`niet`, `vraag`). Zo schrijft een domeinexpert de regels als voorbeelden.

**Sandbox.** Elke aanroep draait in een eigen wasmtime-instantie met fuel- en geheugenlimiet, een vaste klok (`Date.now()` is `i.nu`), deterministische willekeur en geen bestanden, netwerk of omgevingsvariabelen. Hostaanroepen (`stand`, `query`) zijn de enige weg naar buiten, maximaal 100 per haak. Zelfde invoer, zelfde uitkomst.

**Een handeling, één reactie.** Een handeling met meerdere commits wordt opgeslagen als één event per resource (met een gedeeld `transactionid` en `transactionsubject`). De host zet ze voor `reageer` weer samen. Een module mag reageren op wat ze zelf deed, tot drie stappen diep.

**Aanzetten.** `OPENEVENTS_MODULES=/modules` laadt alle mappen met een `module.json` en registreert hun profielen en het basisprofiel; de engine komt uit `OPENEVENTS_JS_RUNNER` (standaard `/modules/js-runner.wasm`, bouwen met `modules/js-runner/build.sh`). `GET /modules` laat zien wat er geladen is. `POST /modules/wekkers?nu=...` (admin) laat wekkers afgaan alsof het dat moment is.

**Gevonden en opgelost tijdens het uitwerken:** de klok van de handeling ging niet mee naar reacties en `mogelijk`; taken en wekkers botsten bij een tweede keer aanmaken (nu upsert); een module kon velden niet kwijt door veldregels; het oude bezwaarprofiel liet iedereen wekkers aanmaken (nu alleen de module, via `trust`).

**Nog niet:** ruimtelijke filters in CQL2 (nu rechthoek plus afstand in de module), opslag voor bijlagen (foto's gaan als data-URL mee), een eigen cursor per module voor reacties, `fetch` naar buiten, governance van wie modulecode reviewt, en WIT-componenten in andere talen. De engine is boa in plaats van QuickJS: puur Rust, zodat de build geen C-toolchain voor WASI nodig heeft.

Waarom een eigen klein contract en niet de plugin-abstractie van Atomic: Atomic-plugins zijn gemaakt voor een generieke datastore (klassen, endpoints, hooks per resource). Een module hier beslist over handelingen in een procedure en zet termijnen. Dat contract is kleiner en vraagt geen kennis van Atomic. De ideeën (wasmtime, JS-engine, fuel, vaste klok) komen wel uit atomic-server, en een adapter naar Atomic blijft mogelijk.

## Waarom modules en geen BPMN-zaaktypen

Zaaktypen in BPMN beschrijven de volgorde van stappen. Het domein zit daar niet in: welke gegevens een aanvraag heeft, welke regels gelden, hoe een termijn wordt verdaagd, welke brief eruit moet, welke koppeling nodig is. Dat wordt er in scripts, formulieren en koppelingen omheen gebouwd. Specialistische pakketten (Wmo en jeugd, vergunningen, belastingen) hebben dat domein wel in hun software. Dus winnen zij, ook al zijn het silo's met een eigen opslag, login, portaal en koppelingen.

Een module neemt het goede van beide:

| | BPMN-zaaktype | Specialistisch pakket | Module |
|---|---|---|---|
| Domeinlogica en regels | buiten het model, in scripts | in code | in code, met tests |
| Gegevensmodel | generiek (eigenschappen) | eigen | eigen, als profiel |
| Termijnen | timers in het proces | in code | timers in de module |
| Opslag, rechten, zoeken, portaal, KCC | van het zaaksysteem | eigen silo | gedeeld (OpenEvents en de rest van de basis) |
| Overstappen | proces opnieuw modelleren | migratie | module wisselen; data en geschiedenis blijven |
| Delen tussen gemeenten | export en import | licentie | open pakket met versie |

BPMN mag blijven waar het helpt: als plaatje van het proces, of als orkestratie binnen een module. Het is alleen niet meer het fundament.

## Wat een module bevat

```
bezwaar/
  module.yaml          # naam, versie, rechten die de module nodig heeft
  profiel.yaml         # types, handelingen, lees- en schrijfregels, views
  schemas/             # JSON Schema per event en per command
  commands.wasm        # handle(command, context) -> commit | fout
  reacties.wasm        # on_event(event, context) -> commits ; on_timer(timer, context) -> commits
  formulieren/         # JSON Schema plus UI-hints per command, voor portaal en console
  tests/               # gegeven / bij / verwacht
```

1. **Profiel (data).** Wordt in OpenEvents geregistreerd. Zie [profielen](profielen.md).
2. **Commands.** Een command is een verzoek met een eigen schema, bijvoorbeeld `bezwaar.indienen` of `bezwaar.ontvankelijkheid-beoordelen`. De module krijgt het command en de actuele stand van het onderwerp. Ze antwoordt met een JSON Commit (een of meer events, met `previousCommit`) of met een fout in `problem+json`.
3. **Reacties.** Een module kan op events reageren (ook van andere modules) en timers zetten. Het antwoord is weer een commit.
4. **Formulieren.** Voor elk command dat een mens geeft, een JSON Schema met UI-hints. Een portaal of medewerkerconsole kan het scherm daaruit maken, zonder code per module.
5. **Tests.** Elke regel als scenario: gegeven deze events, bij dit command, verwacht deze events of deze fout. De tests zijn de specificatie, en een tweede implementatie in een andere taal kan ertegen draaien.

## De modulehost

Modules draaien in een **modulehost** naast OpenEvents. De host kan in dezelfde container zitten, zodat hosten simpel blijft, maar is een apart onderdeel. Zie [ADR-0007](adr/0007-modules-in-wasm.md).

De host:

- neemt commands aan op `POST /commands/{module}/{command}` (met het token van de gebruiker) en roept de module aan;
- volgt de stroom van OpenEvents met een eigen cursor per module en roept `on_event` aan;
- houdt timers bij en roept `on_timer` aan;
- schrijft het resultaat met de identiteit van de module (`actor()` is dan de module, met `act.sub` voor de gebruiker namens wie);
- probeert bij een 412 (iemand anders schreef eerder) het command opnieuw met de nieuwe stand, een paar keer.

Wat een module van de host krijgt:

| Host-functie | Wat |
|---|---|
| `stand(subject)` | de stand van de resource |
| `query(filter)` | een CQL2-query, uitgevoerd met de rechten van de gebruiker, niet die van de module |
| `nu()` | de tijd (zodat tests een vaste tijd kunnen geven) |
| `fetch(url)` | alleen naar adressen die `module.yaml` noemt; geheimen vult de host in, de module ziet ze nooit |
| `log(...)` | logging |

Wat een module niet krijgt: bestanden, netwerk buiten de lijst, geheimen, andere onderwerpen dan via `query`. Rekentijd en geheugen zijn begrensd. Een module is daardoor bijna een pure functie, en dus voorspelbaar en toetsbaar.

Modules kunnen in elke taal die naar WASM-componenten compileert: Rust, Go, C#, en JavaScript via QuickJS. De interface staat in WIT (WebAssembly Component Model). atomic-server heeft deze runtime al (wasmtime, QuickJS, fuel-limieten, `fetch` met allowlist en geheimen die de host invult); die ervaring en code zijn te hergebruiken.

## Voorbeeld: bezwaar

**Commands**

| Command | Door | Regels |
|---|---|---|
| `bezwaar.indienen` | inwoner, gemachtigde | verwijst naar een besluit; binnen 6 weken na bekendmaking (Awb 6:7), anders markeren als mogelijk niet-ontvankelijk |
| `bezwaar.gronden-aanvullen` | indiener | alleen zolang de hersteltermijn loopt |
| `bezwaar.verzuim-herstellen-vragen` | behandelaar | zet hersteltermijn (Awb 6:6) |
| `bezwaar.ontvankelijkheid-beoordelen` | behandelaar | uitkomst ontvankelijk of niet, met motivering |
| `bezwaar.hoorzitting-plannen` | behandelaar | stukken minstens een week vooraf ter inzage (Awb 7:4) |
| `bezwaar.verdagen` | behandelaar | eenmalig, ten hoogste 6 weken (Awb 7:10 lid 3) |
| `bezwaar.beslissen` | behandelaar met mandaat | gegrond, ongegrond, niet-ontvankelijk |
| `bezwaar.intrekken` | indiener | zolang er geen beslissing is |

**Events** (in het profiel): `bezwaar.ingediend`, `bezwaar.gronden-aangevuld`, `bezwaar.hersteltermijn-gezet`, `bezwaar.ontvankelijkheid-beoordeeld`, `bezwaar.hoorzitting-gepland`, `bezwaar.verdaagd`, `bezwaar.beslist`, `bezwaar.ingetrokken`, `bezwaar.termijn-overschreden`.

**Reacties en timers**

- Bij `bezwaar.ingediend`: timer op de beslistermijn (6 weken, of 12 weken met een adviescommissie, Awb 7:10).
- Bij `bezwaar.verdaagd`: timer verschuiven.
- Timer verlopen zonder `bezwaar.beslist`: `bezwaar.termijn-overschreden` (basis voor ingebrekestelling en dwangsom, Awb 4:17).
- Bij `bezwaar.beslist`: een consumer maakt de brief en een klantcontact.

**Lezen** (gewoon via OpenEvents): de indiener ziet zijn bezwaren, de behandelaar ziet bezwaren tegen besluiten van zaaktypen van zijn team, de werkvoorraad is een view gesorteerd op resterende termijn.

**Een test**

```yaml
scenario: verdagen kan maar een keer
gegeven:
  - bezwaar.ingediend:  { besluit: "https://zaken.example.nl/besluiten/1", tijd: "2026-11-01T10:00:00Z" }
  - bezwaar.verdaagd:   { weken: 6 }
bij:
  bezwaar.verdagen:     { weken: 2 }
verwacht:
  fout: { type: "verdagen-al-gebruikt" }
```

## Voorbeeld: melden openbare ruimte

- Command `melding.doen` met een locatie (GeoJSON-punt), categorie en foto's (`dataref`).
- Regel: binnen 25 meter en 7 dagen een open melding van dezelfde categorie? Dan wordt het een `melding.gekoppeld` aan die melding in plaats van een nieuwe. De module vraagt dat met `query("categorie = 'losse-tegel' AND status = 'open' AND s_dwithin(locatie, POINT(...), 25) AND t_after(gemeld, ...)")`.
- Reactie: bij `melding.gedaan` toewijzen aan het team van het gebied, met een query op de gebieden (`s_within`).
- Lezen: de kaart in het portaal is een view met `s_intersects(locatie, <kaartbeeld>)`, live via SSE.

Dit voorbeeld laat zien waarom de filtertaal ruimte moet kennen ([ADR-0006](adr/0006-filtertaal-cql2.md)).

## Delen en versies

- Een module heeft een versie (semver). Het log noemt bij elk event welke module en versie het schreef (`source` plus een kenmerk `module`).
- Een nieuwe versie die eventtypes toevoegt, is een minor-versie. Een versie die de betekenis van een bestaande handeling verandert, is major.
- Modules worden verspreid als ondertekend pakket (bijvoorbeeld een OCI-artefact). Een gemeente kiest welke versie ze draait.
- Een gemeente kan een module aanpassen door een eigen versie te publiceren. Omdat de tests meekomen, ziet ze direct of haar wijziging een regel breekt.

## Wat dit betekent voor een zaaksysteem

Een zaaksysteem op deze basis is: OpenEvents (opslag, lezen, rechten), de modulehost, een set modules (een per domein of zaaktype), consumers (brieven, klantcontact, archief) en een ZGW-façade voor bestaande afnemers. Zie [architectuur](architectuur.md#een-zaaksysteem-op-openevents).

## Volgnummers

Een module kan een veld laten nummeren met een object `{ "$counter": "MOR-{jaar}-{n:6}" }` als waarde (alleen bovenaan in `resourceData` of `patch`). Het register vult het volgende nummer in, per teller en per jaar, in dezelfde transactie: `MOR-2026-000042`. Het is een object en geen tekst, zodat tekst van een inwoner die de module overneemt nooit een teller wordt.

## Termijnen

De wettelijke termijn van een zaak houdt de module bij, met wekkers: verdagen, opschorten
en te laat (`termijn-verstreken`) staan in het profiel van die module. Voor elke module gelijk
is de deadline van een taak: het team of de behandelaar verschuift die met
`openevents.taak.verschoven` (een nieuwe deadline en een reden). De reden staat op de taak en
in de tijdlijn. Dat is de planning van het team; de wettelijke termijn verandert er niet door.


## Overzicht en afwezigheid

Onder Overzicht ziet een medewerker zijn eigen team (de beheerder kiest een team): open taken,
nog niet opgepakt, te laat, deze week af, afgerond in 30 dagen en de doorlooptijd (mediaan).
Daaronder wie wat doet, met een knop om iemands open taken aan een collega over te dragen of
terug te geven aan het team, en de taken per module. Alles komt uit dezelfde query's, binnen
de rechten van wie kijkt.

Wie weg is, meldt dat met `openevents.afwezigheid.gemeld` (tot en met een dag, met een
vervanger). De open taken gaan dan naar de vervanger, of terug naar het team. Het team ziet de
afwezigheid; een ander team niet. `openevents.afwezigheid.beeindigd` zet haar weer uit.
