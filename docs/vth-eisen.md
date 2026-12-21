# VTH: wat een VTH-uitvraag vraagt, en hoe ver OpenEvents is

Een levende checklist. Als richtpunt dient een echte Europese aanbesteding: **'s-Hertogenbosch, "Vergunningsapplicatie VTH-systeem"** ([TenderNed 454780](https://www.tenderned.nl/aankondigingen/overzicht/454780), gepubliceerd 20 december 2026, sluiting 15 februari 2027). Het gaat hier niet om inschrijven, maar om te weten wat een gemeente van een VTH-systeem vraagt en dat stap voor stap in OpenEvents te bouwen. Elke eis staat hieronder met de stand. Pas de stand aan zodra er iets bijkomt, met een test.

**Stand bijgewerkt:** 21 december 2026 (DSO-koppeling erbij).

| Teken | Betekent |
|---|---|
| ✅ | werkt, met een test of scenario |
| 🟡 | deels: de basis is er, er ontbreekt iets (staat erbij) |
| ❌ | nog niet |
| 🏢 | geen software: organisatie, contract, hosting of certificering (alleen benoemd, hoort niet in deze repo) |

## De opdracht in het kort

- 115 medewerkers met een licentie, 3500 vergunningaanvragen en 2300 toezicht- en handhavingszaken per jaar, 6000 dossiers migreren, 20 koppelingen. Start 1 juni 2027, looptijd tot 2038.
- Gunning op beste prijs-kwaliteit: prijs 20%, implementatieplan met migratie 10%, innovatie 5%, **programma van wensen 25%**, **demonstratie 40%**.
- De demonstratie (bijlage 9) heeft vier casussen: vergunningverlening en samenwerkingsruimte (15%), toezicht en handhaving (13%), mobiel toezicht (2%), functioneel beheer (10%).

## Toegangseisen (geen software)

Deze bepalen of een inschrijving meedoet. Ze staan hier zodat ze in beeld blijven; de software kan ze niet oplossen.

| Eis | Wat er staat |
|---|---|
| Referenties | Twee referenties uit de afgelopen drie jaar bij een Nederlandse overheid: een integraal zaakgericht VTH-systeem met DMS, geïmplementeerd met decharge, gebruikt door ten minste 50 medewerkers (beschrijvend document 4.4.1) |
| Certificering | ISO 27001 of aantoonbaar gelijkwaardig (4.4.2), plus assurance (TSP10) en BIO (TSP11) |
| Standaardpakket | "Direct inzetbare standaardtoepassing zonder maatwerk" (ALG1) |
| Overig | Escrow of beheerstichting (ALG9), groeipact Common Ground (ALG12), SLA, exitplan, verwerkersovereenkomst, social return |

## De demonstratie: casussen en stand

De scenario's draaien met `cargo test -p openevents-server --test scenarios` (`SCENARIO=casus` voor alleen deze).

### Casus 1: vergunningverlening en samenwerkingsruimte (15%)

Wolvenhoek 1, een rijksmonument: splitsen in twee woningen en een dakkapel aan de voorzijde, ingediend via het Omgevingsloket. Scenario: [`omgevingsvergunning/tests/casus-1-wolvenhoek-dso.json`](../examples/modules/omgevingsvergunning/tests/casus-1-wolvenhoek-dso.json).

| Onderdeel | Stand | Hoe |
|---|---|---|
| Ontvangen uit OLO/DSO | ✅ | triggerbericht, verzoek en documenten ophalen bij het (fictieve) DSO-LV, activiteiten vertalen, adres in de BAG; dubbel verzoek genegeerd ([docs/dso.md](dso.md), `tests/dso.rs`). Omzetting uit STAM/ebMS nog niet |
| Koppeling basisregistraties | 🟡 | BAG met monumentstatus (stand-in voor RCE), signaal als de rijksmonumentenactiviteit ontbreekt; BRP fictief (docs/brp.md) |
| Gegevens toevoegen of wijzigen | ✅ | `aanvraag.gecorrigeerd`, gegevens aanpassen op de zaakpagina |
| Toewijzen aan functiegroep en behandelaar | ✅ | taak per team, oppakken en toewijzen (basisprofiel) |
| Documenten genereren, opslaan, importeren, exporteren | ✅ | briefeditor met sjablonen, PDF en DOCX (docs/werkplek-brieven.md) |
| Zaken relateren | ✅ | `aanvraag.gerelateerd`; controle verwijst naar vergunning, handhaving naar controle |
| Aanvullende informatie, met notificatie | ✅ | `aanvraag.dso-aangevuld`: alleen nieuwe of gewijzigde bijlagen, verschil zichtbaar, termijn loopt weer |
| Adviezen intern en extern (samenwerkingsruimte), met notificatie | ✅ | vast advies erfgoed bij een rijksmonument; extern advies als samenwerking en actieverzoek in de samenwerkfunctionaliteit, antwoord met documenten terug, oordeel uit de tekst of door de behandelaar geduid; melding bij ontvangst |
| Termijnen bewaken bij opschorten en verlengen | ✅ | opschorten bij aanvulling, verlengen eenmaal, wekkers verschuiven mee |
| Correspondentie en besluiten uit sjablonen, digitaal verzonden | 🟡 | brieven uit sjablonen, berichten aan aanvrager; Berichtenbox en ondertekenen ontbreken |
| Notificatie van een intern advies, doorklikken naar zaak en advies | 🟡 | bericht noemt zaak en advies; doorklikken in de werkplek nog toetsen in een e2e-flow |
| Archivering en vernietiging | 🟡 | bewaartermijn per zaak en vernietigingslijst; MDTO-export ontbreekt |
| Publicatie van aanvraag en besluit | ✅ | kennisgeving aangeleverd bij DROP (fictief) met de URL bij de publicatie, stukken ter inzage tot einde bezwaartermijn, inzage sluit vanzelf; STOP-formaat nog niet |
| Legesberekening | ✅ | legesverordening als data met versies, per activiteit, vraag `leges` vooraf |
| Vier ogen op het besluit | ✅ | `aanvraag.ter-toetsing`, collega besluit |
| Toezicht inplannen | ✅ | na een verleende bouwvergunning plant toezicht een controle met de voorschriften als checklist |

### Casus 2: toezicht en handhaving (13%)

Scenario: [`handhaving/tests/casus-2-wolvenhoek.json`](../examples/modules/handhaving/tests/casus-2-wolvenhoek.json), 48 stappen.

| Onderdeel | Stand | Hoe |
|---|---|---|
| Controle voorbereiden | ✅ | vraag `toezicht/voorbereiding`: vergunningen, voorschriften, eerdere controles, open overtredingen en object op het adres |
| Controlebezoek, bevindingen vastleggen | ✅ | `controle.uitgevoerd` met checklist; verplichte onderwerpen afgedwongen |
| Overtredingen van verschillende ernst | ✅ | LHSO-indeling per overtreding (gevolgen A-D, gedrag 1-4) |
| Meerdere overtreders, ieder aangeschreven | ✅ | eigenaar, aannemer en huurder; voornemen en besluit per overtreder |
| Controlerapport | ✅ | gegenereerd uit de controle, ondertekend door de toezichthouder |
| Voornemen opstellen en ondertekenen | ✅ | `zaak.voornemen-verzonden`, zienswijzetermijn met wekker, zienswijze alleen door een overtreder |
| Handhavingsstrategie toepassen | ✅ | interventievoorstel uit de matrix; afwijken alleen met motivering |
| Hercontrole plannen | ✅ | vanzelf na de begunstigingstermijn, en na een aanwijzing ter plekke |
| Overtredingen volgen | ✅ | eigen resource met status: geconstateerd, aanwijzing, in handhaving, opgeheven, gelegaliseerd |
| Besluitvorming last onder dwangsom: opstellen, beoordelen, vaststellen | ✅ | voorstel door de jurist, vaststellen door iemand met mandaat (vier ogen); zienswijzen moeten in de motivering |
| Termijnen, naderende deadlines, verbeurde dwangsommen | ✅ | signaal drie dagen voor het einde, verlengen met reden, verbeurd per week tot het maximum, inning via module betaling |
| Hercontrole met foto of document | ✅ | foto's met tijd en plek |
| Afronding | ✅ | opgeheven, gelegaliseerd met een vergunning (vanzelf), niet opgepakt, of handmatig |

### Casus 3: mobiel toezicht (2%)

Scenario: [`toezicht/tests/mobiel-offline-aanwijzing.json`](../examples/modules/toezicht/tests/mobiel-offline-aanwijzing.json).

| Onderdeel | Stand | Hoe |
|---|---|---|
| Objectgegevens op een mobiel | 🟡 | vraag voorbereiding geeft alles; een mobiel scherm ontbreekt |
| Zaak starten zonder internet | 🟡 | datamodel klaar: de app kiest het subject, `vastgelegdOp` en idempotent schrijven; een app met offline opslag ontbreekt |
| Vergunning en bouwtekening inzien | 🟡 | vergunning en bijlagen in de voorbereiding; tekeningviewer ontbreekt |
| Locatie op de kaart | 🟡 | kaart in de werkplek, nog niet voor controles |
| Geplande controle opvragen, onderwerpen bekijken | ✅ | taak en checklist |
| Overtredingen en foto's vastleggen | ✅ | |
| Ter plekke afdoen met een aanwijzing | ✅ | alleen bij gevolgen A of B, met hersteldatum en vanzelf een hercontrole |

### Casus 4: functioneel beheer (10%)

| Onderdeel | Stand | Hoe |
|---|---|---|
| Autorisatieprofiel dat twee afdelingen scheidt | 🟡 | regels per type op team en rol (docs/autorisatie.md); een beheerscherm ontbreekt, regels staan in het profiel |
| Nieuwe gebruiker ziet alleen zijn taken | ✅ | taken per team en behandelaar, leesregels in de query-engine |
| Workflow kopiëren of nieuw maken | 🟡 | een module kopiëren en aanpassen kan, met de tests erbij; geen grafische editor (WNS10, WNS13) |
| Documentsjabloon met versiebeheer en zaakgegevens | 🟡 | sjablonen met velden uit de zaak; terugzetten naar een eerdere versie ontbreekt |
| Checklist koppelen aan proces of taak | 🟡 | checklist per controle, afgeleid van de activiteiten; beheerscherm ontbreekt |
| Legesregel inrichten, aan zaaktype koppelen, tarieven wijzigen | ✅ | `legesverordening.vastgesteld` door functioneel beheer, met ingangsdatum en vorige versie; lopende zaken houden hun tarief |
| Van acceptatie naar productie | 🟡 | profielen, modules en verordening zijn bestanden en events; een exportknop ontbreekt |
| Autorisaties in de rapportagemodule | 🟡 | elke query volgt de leesregels; een rapportagemodule ontbreekt |
| Foutmeldingen en storingen loggen | 🟡 | `/health`, `/metrics`, weigeringen met reden; berichtenlog en herverwerken voor de DSO-koppeling (FB8, FB13); nog geen scherm |

## Wat nu het meeste oplevert

Gerangschikt op wat het weegt in de gunning en wat ontbreekt. Elk punt wordt een module, handeling of scherm met een test.

1. **DSO-LV afmaken** (KOP6, VRG1, GVO6, GVO8, GVO38): de koppeling staat ([docs/dso.md](dso.md)) en is getest tegen een fictief DSO-LV. Nog te doen: STAM/ebMS omzetten, samenwerking sluiten en documenten delen, rechten op documenten, STOP voor DROP, en testen tegen de pre-productieomgeving van het DSO.
2. **Mobiele toezichtapp met offline opslag** (casus 3, MTZ1-2, WNS55-59): de werkplek als PWA met een lokale wachtrij van handelingen; het datamodel is er al voor gemaakt.
3. **Beheerschermen** (casus 4, FB3-FB12, WNS10-16): autorisatieregels, checklists, sjabloonversies en legesverordening in een scherm in plaats van in bestanden; export en import tussen omgevingen; afhankelijkheden van een wijziging tonen.
4. **E2e-flows in de werkplek** voor casus 1 en 2, zoals er al een voor bezwaar is (docs/e2e.md), zodat de demo een geteste route door de echte schermen is.
5. **Archief** (IB): MDTO-export, selectielijst aan resultaattypen, archiefcontroles.
6. **Wensen met veel punten die nog ontbreken:** visueel procesontwerp (WNS10, 1 punt), beheerst nieuwe functies aanzetten (WNS19, 1), stempelen (WNS33, 1), concept en definitief in één document (WNS40, 1), anonimiseren (WNS52, 1), plus AI-ondersteuning (WNS8, 0,5) waarvoor `diensten/context.mjs` al de juridische context per stap klaarzet.
7. **Koppelingen:** ZGW-façade voor lezen door Open Inwoner en KISS (KOP16), Berichtenbox (KOP15), Entra ID (KOP4), Unit4 (KOP9), BRP-volgen (KOP14).

## Telling

| | ✅ | 🟡 | ❌ | 🏢 |
|---|---|---|---|---|
| Eisen (261) | 95 | 75 | 49 | 42 |
| Wensen (59) | 14 | 22 | 23 | 0 |
| Wensenpunten (25) | 5,65 | 8,75 | 10,6 | 0 |

Op 21 december 2026 bij de eerste telling: eisen 87, 77, 55, 42; wensenpunten 5,65, 8,5, 10,85.

## Alle eisen en wensen

Uit bijlage 7 (programma van eisen en wensen) en bijlage 8 (invulformulier wensen). De volledige toelichting per eis staat in de bijlagen zelf.

### Algemeen

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| ALG1 | Beschikken over een direct inzetbare standaardtoepassing | ❌ | OpenEvents is geen standaardpakket zonder maatwerk; modules zijn wel configuratie plus code met tests |
| ALG2 | Voldoen aan actuele en toekomstige wet- en regelgeving | 🟡 | Awb, Ow en Woo in modules; AVG: wissen en bewaartermijnen (docs/wissen.md); Archiefwet: zie IB |
| ALG3 | Ondersteunen van wettelijke VTH-taken | 🟡 | Omgevingswet (vergunning, toezicht, handhaving), Awb, Woo, bezwaar; Alcoholwet, APV, Bibob (alleen toets), Wok, Tabakswet nog niet |
| ALG4 | Beschikbaarheid, onderhoud en ondersteuning van de oplossing | 🏢 |  |
| ALG5 | Actueel houden van wetgeving, standaarden en koppelingen | 🏢 |  |
| ALG6 | Ondersteunen van huidige en toekomstige wettelijke taken | 🟡 | zie ALG3 |
| ALG7 | Voldoen aan gemeentelijke architectuur- en beveiligingskaders | ❌ | Bijlage 15a/15b en 16 nog niet getoetst |
| ALG8 | Inclusief onderhoud, updates en acceptatieomgeving | 🏢 |  |
| ALG9 | Waarborgen van continuïteit van dienstverlening | 🏢 | escrow; open source (EUPL/MIT) helpt |
| ALG10 | Verantwoordelijkheid voor onderaannemers en partners | 🏢 |  |
| ALG11 | Inclusief alle benodigde licenties, certificeringen en verklaringen | 🏢 |  |
| ALG12 | Ondersteunen van Common Ground-principes | 🏢 | groeipact ondertekenen |
| ALG13 | Waarborgen van eigenaarschap en overdraagbaarheid van gegevens | ✅ | alle data is een eventlog plus stand; export via /events en /query |
| ALG14 | Transparantie van algoritmen en AI-toepassingen | 🟡 | nog geen AI-functies, dus nu niets te publiceren; diensten/context.mjs bereidt LLM-hulp voor |
| ALG15 | Vaststellen en ondertekenen van de verwerkersovereenkomst | 🏢 |  |

### Gebruiksvriendelijkheid

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| GBV1 | Beschikken over een geïntegreerde helpfunctie | ❌ | geen helpfunctie |
| GBV2 | Duidelijk tonen en valideren van verplichte velden | ✅ | formulieren uit JSON Schema (required), validatie server-side |
| GBV3 | Tonen van begrijpelijke systeemmeldingen | ✅ | weigeringen geven een leesbare reden (problem+json) |
| GBV4 | Ondersteunen van UTF-8 tekens en diakrieten | ✅ | UTF-8 overal |
| GBV5 | Diakriet- en hoofdletterongevoelig zoeken | ❌ | zoeken niet diakriet- en hoofdletterongevoelig getest |
| GBV6 | Signaleren van binnengekomen adviezen | ✅ | bericht aan behandelaar of team bij advies ontvangen (omgevingsvergunning 0.2.0) |
| GBV7 | Voorkomen van dubbele afhandeling van groepsmeldingen | ✅ | teamtaak oppakken (openevents.taak.opgepakt) haalt hem weg bij de anderen |
| GBV8 | Inzichtelijke en filterbare persoonlijke werkvoorraad | ✅ | werkplek: Mijn werk, Mijn team, filters, opgeslagen weergaven |
| GBV9 | Automatische termijnbewaking | ✅ | wekkers per termijn, signaal vooraf (beslistermijn, begunstigingstermijn) |
| GBV10 | Automatisch vullen van beschikbare gegevens | 🟡 | BRP/BAG bij een zaak, checklist uit vergunning; voorinvullen formulieren |
| GBV11 | Direct openen van documenten binnen de applicatie | 🟡 | documenten bij een zaak, PDF in de browser; geen viewer voor bouwtekeningen |
| GBV12 | Beschikken over een overzichtelijke startpagina | ✅ | werkplek-startscherm met taken en signalen |
| GBV13 | Uitgebreide zoekfunctionaliteit | 🟡 | zoeken vanaf elk scherm, ook in brieven; zoeken op adres en betrokkenen niet compleet |

### Functioneel beheer

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| FB1 | Zelfstandig uitvoeren van beheeractiviteiten | 🟡 | profielen, sjablonen en legesverordening zonder leverancier; procesregels zijn nog code in een module |
| FB2 | Signaleren van technische verstoringen en koppelingsproblemen | 🟡 | /health, /metrics en `GET /dso/status` (bereikbaarheid, fouten); geen melding aan een beheerder |
| FB3 | Functioneel beheer kan zaaktypen inrichten en aanpassen | 🟡 | zaaktype = profiel plus module; sjablonen en leges als data; statussen en resultaten zitten in de module |
| FB4 | Configureren van verplichte en optionele processtappen | ❌ | processtappen niet per gemeente aan of uit te zetten |
| FB5 | Koppelen van sjablonen aan processtappen | 🟡 | sjablonen per soort zaak (werkplek-brieven); koppelen aan een processtap niet |
| FB6 | Configureren van termijnbewaking per zaaktype en processtap | 🟡 | termijnen in de module; per gemeente instelbaar nog niet |
| FB7 | Kunnen testen van processen en configuraties in een testomgeving | 🟡 | elke module heeft scenariotests; een aparte acceptatieomgeving is hosting |
| FB8 | Inzicht kunnen bieden in het berichtenverkeer tussen de toepassing en gekoppelde systemen, inclusief de status van verzonden en ontvangen berichten. | ✅ | `openevents.koppelbericht` voor elk bericht van en naar het DSO-LV, met status, reden en pogingen; alleen functioneel beheer leest het (docs/dso.md) |
| FB9 | Kunnen exporteren en importeren van configuraties tussen omgevingen. | 🟡 | profielen, modules en verordening zijn bestanden of events, dus over te zetten; geen knop |
| FB10 | Kunnen configureren van schermen, velden, sjablonen en validaties zonder maatwerk | 🟡 | schermen volgen uit schema; regels en validaties nog in code |
| FB11 | Centraal kunnen beheren van configuraties | 🟡 | GET /modules, /profiles; geen beheerscherm met afhankelijkheden |
| FB12 | Kunnen toepassen van versiebeheer op workflows | 🟡 | modules hebben semver; lopende zaken op oude versie houden nog niet |
| FB13 | Kunnen herverwerken van uitgevallen of afgekeurde berichten op koppelvlakken | ✅ | `POST /dso/berichten/{id}/opnieuw` voor een uitgevallen bericht; uitgaande berichten gaan na een storing vanzelf verder |
| FB14 | Kunnen beheren van sjablonen. | ✅ | briefeditor met sjablonen (werkplek) |
| FB15 | Kunnen opnemen van gegevens uit de oplossing in sjablonen. | ✅ | sjabloonvelden uit zaak en gerelateerde resources |
| FB16 | Kunnen toepassen van verschillende veldtypen in sjablonen. | 🟡 | vrije velden en keuzes; conditionele velden beperkt |
| FB17 | Kunnen afdwingen van verplichte velden in sjablonen. | 🟡 | zie FB16 |
| FB18 | Kunnen beheren van sjabloonversies. | 🟡 | sjablonen zijn versievast per brief; terugzetten van een versie nog niet |

### Generiek VTH-Omgevingswet

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| GVO1 | Kunnen registeren van de beschikking | 🟡 | besluit als eigen resource (type, datum, voorschriften); geldigheid en activiteiten ontbreken |
| GVO2 | Kunnen registreren van correspondentie | ✅ | berichten en brieven bij de zaak, met tijdlijn |
| GVO3 | Leveren van geïntegreerde zaak- en documentopslag | ✅ | zaak en documenten in OpenEvents, bestanden in S3 |
| GVO4 | Kunnen registreren van een formeel, vastgesteld document | 🟡 | controlerapport ondertekend; algemene vaststelling van documenten niet |
| GVO5 | Kunnen vastleggen en registreren beslissing/advies voor vervolg op basis van beoordeling geconstateerde situatie | ✅ | advies met uitkomst en toelichting; handhaving met LHSO-indeling |
| GVO6 | Kunnen starten, stoppen, wijzigen en verwijderen van een samenwerking in de Samenwerkfunctionaliteit van het DSO-LV | 🟡 | samenwerking starten per zaak (BEHANDELEN, met verzoeknummer); stoppen, wijzigen en verwijderen niet |
| GVO7 | Kunnen uitzetten en ontvangen van actieverzoeken via de Samenwerkfunctionaliteit van het DSO-LV | ✅ | actieverzoek uitzetten bij een extern advies, antwoord en weigering ophalen, actieverzoek op GEREED (tests/dso.rs) |
| GVO8 | Kunnen opslaan en opvragen van documenten in de Samenwerkfunctionaliteit van het DSO-LV | 🟡 | documenten uit een actieverzoek opvragen en bij het advies bewaren; zelf documenten in de samenwerking zetten niet |
| GVO9 | Kunnen opzoeken van begrippen in de stelselcatalogus | ❌ | stelselcatalogus niet gekoppeld |
| GVO10 | Kunnen bevragen van gegevens in de basis- of kernregistraties | 🟡 | BRP (fictief, volgens spec) en BAG; KVK, BRK, BGT niet |
| GVO11 | Kunnen versturen van berichten aan initiatiefnemer, indiener en belanghebbende | ✅ | berichten aan aanvrager, overtreders en wie een zienswijze gaf |
| GVO12 | Kunnen vastleggen van resultaten van inhoudelijke toetsing van de activiteiten | 🟡 | checklist en bevindingen bij toezicht; toetsingsprotocol bij vergunning niet |
| GVO13 | Kunnen laten accorderen van de concept beschikking | ✅ | ter toetsing en vier ogen (omgevingsvergunning 0.2.0, handhaving) |
| GVO14 | Kunnen aangeven van een risicoprofiel | ❌ |  |
| GVO15 | Kunnen bepalen en registreren van de te volgen procedure | ✅ | regulier of uitgebreid uit de activiteiten |
| GVO16 | Kunnen controleren of de aangevraagde of geconstateerde activiteiten vergunningplichtig, meldingplichtig of vergunningvrij zijn | 🟡 | signaal als het pand een rijksmonument is en de activiteit ontbreekt |
| GVO17 | Ondersteunen van de beoordeling van vergunningplicht, meldingsplicht of vergunningvrijheid | ❌ | geen vergunningcheck (vragenboom) in de behandeling |
| GVO18 | Kunnen ondersteunen in het maken van een integrale afweging op basis van verzamelde adviezen | 🟡 | alle adviezen bij de zaak; geen apart overzicht knelpunten |
| GVO19 | Kunnen opstellen van een besluit | 🟡 | besluit met motivering en voorschriften, brief uit sjabloon |
| GVO20 | Kunnen opstellen van een toetsingsdocument | ❌ |  |
| GVO21 | Kunnen vastleggen van samenhang met andere procedures/besluitvorming | ✅ | handhaving rondt af als een vergunning op het adres de overtreding legaliseert |
| GVO22 | Kunnen autoriseren op rapportage-uitvoer | 🟡 | autorisatie zit in de query-engine, dus ook in elke rapportage via /query; geen rapportagemodule |
| GVO23 | Kunnen inplannen van werkzaamheden | ✅ | taken toewijzen, oppakken, prioriteren |
| GVO24 | Kunnen (flexibel) inrichten van de werkprocessen | ✅ | handelingen zijn niet lineair: wat kan, volgt uit de stand (mogelijk) |
| GVO25 | Kunnen aanwijzen van hoofdbehandelaar/behandelaren/ adviseurs | ✅ | team, behandelaar, adviseur per taak |
| GVO26 | Kunnen bewaken van de status van (interne en externe) adviesaanvraag | ✅ | adviezen met status, termijn en signaal bij te laat |
| GVO27 | Kunnen bewaken van de status van een zaak | ✅ | status per zaak, ook voor de aanvrager (Mijn Overheid-demo) |
| GVO28 | Kunnen doen van termijnbewaking zoals gedefinieerd volgens de wet / conform eigen service (instelbaar) termijnen | ✅ | termijnen per advies en per handeling |
| GVO29 | Kunnen koppelen op basis van de Standaard Zaakgericht Werken API (ZGW API) | 🟡 | Notificaties-adapter en Documenten API; geen volledige ZGW-façade naar buiten |
| GVO30 | Kunnen aanvragen van intern advies | ✅ | intern advies met taak en melding |
| GVO31 | Kunnen agenderen van een nieuwe (gerelateerde) zaak | ✅ | controle uit vergunning, handhaving uit controle, hercontrole uit handhaving |
| GVO32 | Kunnen controleren op bestaande (afgehandelde of lopende) zaken (o.a. vergunning, toezicht, handhaving, wijziging omgevingsplan) | ✅ | vraag toezicht/voorbereiding: vergunningen, controles, overtredingen op het adres |
| GVO33 | Kunnen registeren van een zaak | ✅ |  |
| GVO34 | Kunnen relateren van een zaak aan één of meer andere gerelateerde zaken | 🟡 | relaties via verwijzingen en aanvraag.gerelateerd; overzicht met status in de werkplek beperkt |
| GVO35 | Kunnen samenwerken met ketenpartners op basis van Zaakgericht Werken | ❌ |  |
| GVO36 | Kunnen werken op basis van de interbestuurlijke ZTC-Omgevingswet | ❌ | ZTC-Omgevingswet niet gebruikt |
| GVO37 | Kunnen abonneren op en ontvangen van notificaties van de Samenwerkfunctionaliteit van het DSO-LV | ✅ | notificaties van de samenwerkfunctionaliteit periodiek opgehaald, elk een keer verwerkt |
| GVO38 | Kunnen opvragen, toevoegen, wijzigen, verwijderen van rechten op documenten in een Samenwerking in de Samenwerkfunctionaliteit van het DSO-LV | ❌ |  |
| GVO39 | Kunnen versturen van notificaties aan andere systemen als er gegevens in de VTH-toepassing zijn gewijzigd | ✅ | elke wijziging is een event op de stroom (SSE) en via Notificaties |
| GVO40 | Kunnen borgen van duurzame toegankelijkheid van informatie over de procesuitvoering | 🟡 | eventlog is duurzaam; MDTO-export ontbreekt |
| GVO41 | Kunnen bevragen en wijzigen van gegevens in de Zaakregistratiecomponent op basis van de Zaakgericht Werken standaard (API) | 🟡 | zie GVO29 |
| GVO42 | Kunnen ophalen van een Zaaktype uit een Zaaktypecatalogus via de Zaakgericht Werken standaard (API) | ❌ |  |
| GVO43 | Kunnen bevragen en wijzigen van gegevens in het Besluitenregistratiecomponent op basis van de Zaakgericht Werken standaard (API) | ❌ |  |
| GVO44 | Kunnen koppelen van documenten aan een Zaak | ✅ |  |
| GVO45 | Kunnen registreren van de gemeentelijke legesregeling | ✅ | legesverordening als data met versies (omgevingsvergunning 0.2.0) |
| GVO46 | Kunnen uitwisselen van gegevens in de financieel component | ❌ | geen koppeling met een financieel systeem; betalingen via module betaling |
| GVO47 | Kunnen afronden van het proces na het opstellen van de (concept)beschikking | ✅ |  |
| GVO48 | Kunnen beheren van leefomgevingsobjecten en -activiteiten | ❌ | geen register van leefomgevingsobjecten en activiteiten |
| GVO49 | Kunnen raadplegen van lopende en afgeronde zaken | ✅ |  |
| GVO50 | Inzicht in persoonlijke werkvoorraad en lopende zaken | ✅ |  |
| GVO51 | Raadplegen/Inzien zaken | ✅ |  |
| GVO52 | Herverdelen/werkverdelen | ✅ | bulk toewijzen in de werkplek; afwezigheid met vervanger |
| GVO53 | Zaken kunnen aanmaken | ✅ |  |
| GVO54 | Kunnen vastleggen van relevante gegevens bij een zaak | ✅ |  |
| GVO55 | Kunnen opstellen, wijzigen en raadplegen van documenten | ✅ | briefeditor, documenten bij een zaak |
| GVO56 | Kunnen beperken van wijzigingen op documenten. | 🟡 | versievaste brieven; vergrendelen na vaststelling nog niet |
| GVO57 | Ondersteunen van IFC-bestanden in vergunningdossiers | ❌ | IFC niet ondersteund |

### Vergunningen

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| VRG1 | Kunnen ontvangen van het triggerbericht uit DSO-LV | 🟡 | triggerbericht als JSON op `/dso/verzoeknotificatie`, met sleutel, vastgelegd en dubbel genegeerd (docs/dso.md); de omzetting uit STAM/ebMS niet |
| VRG2 | Kunnen signaleren van mutaties op afgesloten of afgeronde zaken | ✅ | signaal en taak bij een aanvulling na afsluiten (0.2.0) |
| VRG3 | Kunnen ontvangen en verwerken van wijzigingsberichten vanuit het DSO | ✅ | aanvullen en intrekken uit het DSO-LV, per versie; alleen nieuwe of gewijzigde documenten opgehaald (tests/dso.rs) |
| VRG4 | Kunnen ophalen van het Verzoek uit DSO-LV | ✅ | verzoek per versie opgehaald uit Verzoeken afhandelen, activiteiten vertaald met een tabel, adres in de BAG gezocht (tests/dso.rs) |
| VRG5 | Kunnen ophalen van de bijlagen bij het Verzoek uit het DSO-LV | ✅ | documenten opgehaald, hash gecontroleerd, bewaard als bijlage; ongewijzigde niet opnieuw |
| VRG6 | Kunnen aanbrengen van relatie tussen DSO-LV Verzoeknummer met de zaaknummer(s) van het betreffende bevoegd gezag | ✅ | verzoeknummer bij de zaak, dubbel verzoek geweigerd |
| VRG7 | Kunnen doorsturen van het Verzoek via DSO-LV naar ander bevoegd gezag | ✅ | `aanvraag.doorgestuurd` door de behandelaar, de koppeling stuurt door via het DSO-LV en bevestigt |
| VRG8 | Kunnen overnemen van begrippen uit de stelselcatalogus, met een link daar naar toe | ❌ |  |
| VRG9 | Kunnen geheel of gedeeltelijk buiten behandeling stellen van een aanvraag | 🟡 | buiten behandeling na onbeantwoorde aanvulling; gedeeltelijk niet |
| VRG10 | Kunnen laten toetsen van de beschikking inclusief legesberekening c.q. -beschikking | ✅ | ter toetsing, besluit door een collega; leges in het besluit |
| VRG11 | Kunnen berekenen van leges op basis van gemeentelijke legesregeling | ✅ | per activiteit uit de verordening die gold op de dag van ontvangst; vraag leges |
| VRG12 | Kunnen controleren of de aanvraag voldoet aan de indieningsvereisten, of de initiatiefnemer participatie heeft georganiseerd en of alle noodzakelijke bijlagen zijn aangeleverd | 🟡 | aanvullen met opschorting; geen check op indieningsvereisten |
| VRG13 | Ondersteunen van integrale advisering en afweging | ✅ |  |
| VRG14 | Kunnen samenstellen van activiteiten tot een integraal besluit | 🟡 | meerdere activiteiten in een besluit; motivering per activiteit niet |
| VRG15 | Kunnen opschorten van de beslistermijn | ✅ |  |
| VRG16 | Kunnen verlengen van de termijn van de te volgen procedure | ✅ | verlengen beslistermijn en begunstigingstermijn |
| VRG17 | Kunnen instellen en bijhouden van doorlooptijden gedurende het aanvraagproces | ❌ | geen servicetermijnen naast de wettelijke |
| VRG18 | Kunnen doen van verzoek om wijziging in omgevingsplan | ❌ |  |
| VRG19 | Kunnen verwerken van meerdere activiteiten van hetzelfde type in het Verzoek | ✅ | elke activiteit telt in de leges, ook twee van hetzelfde type |
| VRG20 | Kunnen tonen van vragen en antwoorden uit de vragenboom die meegestuurd zijn in het Verzoek-bericht | ✅ | vragenboom bij de aanvraag |
| VRG21 | Kunnen publiceren van een aanvraag en besluit via het officiele publicatiemechanisme (DROP) | 🟡 | kennisgeving van aanvraag en besluit aangeleverd bij DROP (fictief), met URL bij de publicatie; nog geen STOP-document |
| VRG22 | Kunnen publiceren van een Buitenplanse Omgevingsplanactiviteit (ook wel BOPA of afwijkvergunning genoemd) via het officiële publicatiemechanisme (DROP) | ❌ |  |
| VRG23 | Kunnen registreren van de aanvraag of melding buiten omgevingsloket om | ✅ | aanvraag zelf of door een medewerker |
| VRG24 | Kunnen beschikbaarstellen van aanvraag en besluit ten behoeve van publicatie en ter inzagelegging | 🟡 | stukken openbaar markeren en ter inzage tot einde bezwaartermijn |
| VRG25 | Kunnen afronden van de aanvraag | ✅ |  |
| VRG26 | Kunnen tonen van verschil van inhoud tussen ingediende verzoeken met hetzelfde verzoeknummer | ✅ | aanvulling toont nieuwe, gewijzigde en verwijderde bijlagen en gewijzigde gegevens |
| VRG27 | Kunnen ophalen van alleen nieuwe bijlagen van een aanvullend verzoek | ✅ |  |
| VRG28 | Kunnen verwerken van triggerberichten als niet-uitvoerende instantie | ❌ |  |
| VRG29 | Ondersteunen van verwerking door een ander bevoegd gezag | ❌ |  |
| VRG30 | Kunnen tonen van gerelateerde verzoeken | 🟡 | zaken op hetzelfde adres via vraag voorbereiding; DSO-verzoeken in een gebied niet |
| VRG31 | Kunnen verwijderen van documenten uit het documentregistratiesysteem | 🟡 | openevents.document.verwijderd |
| VRG32 | Ondersteunen van formele vaststelling van documenten en beschikkingen | 🟡 | zie GVO13 |
| VRG33 | Beschikken over voldoende gebruikerslicenties voor betrokken afdelingen | 🏢 |  |
| VRG34 | Kunnen agenderen van zaken voor intern en extern overleg | ❌ |  |
| VRG35 | Kunnen aanvullen van afgesloten zaken met documenten en informatie | 🟡 | aanvulling na afsluiten wordt opgeslagen en gesignaleerd; heropenen niet |

### Toezicht

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| TOE1 | Kunnen opstellen van een controlerapportage | ✅ | controlerapport uit bevindingen, foto's en overtredingen, ondertekend (module toezicht) |
| TOE2 | Kunnen registreren van toezichtsmomenten | ✅ |  |
| TOE3 | Kunnen registreren van overtredingen en herstelmomenten | ✅ | overtreding met status, aanwijzing met hersteldatum, opheffen bij hercontrole |
| TOE4 | Kunnen ondersteunen van het plannen en uitvoeren van controles | ✅ | plannen, taak, hercontrole vanzelf |

### Handhaving

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| HND1 | Kunnen categoriseren van geconstateerde situatie/overtreding m.b.t. landelijke handhavingsstrategie | ✅ | LHSO gevolgen A-D en gedrag 1-4, interventievoorstel (vraag interventie) |
| HND2 | Kunnen prioriteren van de geconstateerde overtredingen | ✅ | prioriteren met motivering, ook niet oppakken |
| HND3 | Kunnen samenstellen van activiteiten tot een integraal besluit | 🟡 | meerdere overtredingen en overtreders in een zaak; integraal besluit per overtreder |
| HND4 | Kunnen verlengen van het termijn van de te volgen procedure | ✅ | begunstigingstermijn verlengen met reden |
| HND5 | Direct inzicht in de actuele fase van een zaak | ✅ | status in elke lijst |
| HND6 | Kunnen registreren van (geconstateerd) naleefgedrag gekoppeld aan (een) thema | ✅ | naleefgedrag per controle, thema per overtreding |

### Mobiel toezicht

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| MTZ1 | Kunnen gebruiken van een mobiele applicatie voor toezicht. | 🟡 | werkplek is een webapp; geen iOS/Android-app |
| MTZ2 | Offline kunnen uitvoeren van toezichtswerkzaamheden. | 🟡 | datamodel klaar voor offline (eigen subject, vastgelegdOp, idempotent); app met offline opslag niet |
| MTZ3 | Kunnen toepassen van autorisaties binnen de mobiele applicatie. | ✅ | zelfde regels, zelfde API |
| MTZ4 | Kunnen raadplegen van relevante zaakgegevens vanuit de VTH toepassing | ✅ | vraag voorbereiding |
| MTZ5 | Kunnen uitvoeren van toezichttaken. | ✅ |  |
| MTZ6 | Kunnen registreren van bevindingen. | ✅ |  |
| MTZ7 | Kunnen gebruiken van configureerbare inspectieformulieren en checklists. | 🟡 | checklist per controle en uit de vergunning; beheerscherm niet |
| MTZ8 | Kunnen afdwingen van verplichte invoer en validaties. | ✅ | verplichte onderwerpen afgedwongen |
| MTZ9 | Kunnen vastleggen van foto's. | 🟡 | foto's als verwijzing bij controle en overtreding; camera in de app niet |
| MTZ10 | Kunnen registreren van fotometadata. | ✅ | tijd en plek per foto, anders die van de controle |
| MTZ11 | Kunnen toevoegen van documenten en bijlagen. | ✅ |  |
| MTZ12 | Kunnen raadplegen van kaartmateriaal. | 🟡 | kaart in de werkplek; nog niet voor controles |
| MTZ13 | Kunnen genereren van inspectierapportages. | ✅ | rapport gegenereerd |
| MTZ14 | Kunnen uitwisselen van gegevens tussen mobiele applicatie en VTH-oplossing. | ✅ | zelfde stroom, live |
| MTZ15 | Kunnen configureren van inspectieformulieren op basis van processen en zaaktypen. | 🟡 | checklist volgt uit activiteiten van de vergunning |
| MTZ16 | Kunnen intekenen op (bouw)tekeningen. | ❌ |  |
| MTZ17 | Kunnen raadplegen van bouwkundige documenten in PDF-formaat | 🟡 | PDF in de browser |
| MTZ18 | Kunnen inzien van managementinformatie middels een managementdashboard | ❌ |  |

### Digitaal ter inzage leggen

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| DI1 | Kunnen gebruiken van een toepassing voor digitale ter inzage legging | 🟡 | publicatie met stukken ter inzage (0.2.0) |
| DI2 | Digitaal beschikbaar kunnen stellen van documenten | 🟡 | zie DI1; kennisgeving naar DROP (fictief), stukken ter inzage via OpenEvents |
| DI3 | Kunnen genereren van een verwijzing naar ter inzage gelegde documenten | 🟡 | publicatie heeft een url |
| DI4 | Automatisch kunnen beëindigen van digitale ter inzage legging. | ✅ | inzage sluit vanzelf na de bezwaartermijn |
| DI5 | Automatisch kunnen verwijderen van documenten | 🟡 | lijst ter inzage leeg; bestanden uit een publicatieplatform verwijderen niet |

### Autorisatie

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| AUT1 | Ondersteunen van autorisatiebeheer | ✅ | regels in profielen (docs/autorisatie.md) |
| AUT2 | Autoriseren op basis van rollen, organisatie-eenheden en medewerkers | ✅ | rol, team, mandaat uit het token |
| AUT3 | Autoriseren op basis van zaaktypen en zaken | ✅ | per type en per stand (CQL2) |
| AUT4 | Centraal beheren van rollen en autorisaties | 🟡 | centraal in profielen; geen beheerscherm |

### Data en BI

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| DBI1 | Beschikken over geïntegreerde BI- en managementinformatie | ❌ |  |
| DBI2 | Beschikbaar stellen van data voor externe rapportage- en analysevoorzieningen | ✅ | /query en de stroom |
| DBI3 | Waarborgen van continuïteit bij wijzigingen in het datamodel | 🟡 | profielversies; compatibiliteitscheck nog niet |
| DBI4 | Ondersteunen van het Gemeentelijk Gegevensmodel (GGM) | ❌ |  |
| DBI5 | Beschikbaar stellen van een rechtenvrije GGM-mapping | ❌ |  |
| DBI6 | Ondersteunen van dataontsluiting voor BI-doeleinden | ✅ |  |
| DBI7 | Ondersteunen van gegevensopvraging door het gemeentelijk dataplatform | ✅ |  |
| DBI8 | Kunnen genereren van een TAM-controle- of afwijkingsrapportage | ❌ |  |
| DBI9 | Kunnen genereren van een CBS rapportage (W011) | ❌ |  |

### Techniek, security en privacy

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| TSP1 | Ondersteunen van actuele browsers en platformen | ✅ |  |
| TSP2 | Werken zonder aanvullende clientsoftware | ✅ |  |
| TSP3 | Ondersteunen van volledige en onveranderbare auditlogging | ✅ | append-only log, elke wijziging met actor |
| TSP4 | Registreren en beschikbaar stellen van beveiligingsauditlogs | 🟡 | raadpleeglog BRP; securitylog niet apart |
| TSP5 | Leveren van een volledig beheerde SaaS-toepassing | 🏢 | SaaS-beheer |
| TSP6 | Voldoen aan de security-eisen van Internet.nl | 🏢 | hosting |
| TSP7 | Voldoen aan SSL Labs A+ beveiligingsscore | 🏢 | hosting |
| TSP8 | Voldoen aan Security Headers A+ beveiligingsscore | 🟡 | security headers (docs/beheer.md) |
| TSP9 | Melden en inzichtelijk maken van beveiligingsincidenten | 🏢 |  |
| TSP10 | Beschikken over onafhankelijke assurance-verklaringen | 🏢 | ISAE 3402 / SOC 2 |
| TSP11 | Voldoen aan de BIO en toekomstige BIO 2.0/Cyberbeveiligingswet | 🏢 | BIO |

### AI

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| AI1 | Transparantie over AI-functionaliteiten en classificatie | 🏢 | pas relevant met AI-functies |
| AI2 | Geen toepassing van verboden AI-praktijken | 🟡 | geen AI-functies; menselijke besluitvorming is het ontwerp |
| AI3 | Voldoen aan actuele verplichtingen uit de AI Act | 🏢 | pas relevant met AI-functies |
| AI4 | Aantoonbare compliance voor hoog-risico AI-systemen | 🏢 | pas relevant met AI-functies |
| AI5 | Beschikbaar stellen van AI-documentatie en transparantie-informatie | 🏢 | pas relevant met AI-functies |
| AI6 | Ondersteunen van uitlegbaarheid en reproduceerbaarheid van AI-uitkomsten | 🏢 | pas relevant met AI-functies |
| AI7 | Ondersteunen van menselijke controle op AI-uitkomsten | 🏢 | pas relevant met AI-functies |
| AI8 | Geen autonome besluitvorming door AI | ✅ | geen AI-functies; menselijke besluitvorming is het ontwerp |
| AI9 | Inzicht bieden in de impact van AI op grondrechten | 🏢 | pas relevant met AI-functies |
| AI10 | Voorkomen en monitoren van bias en discriminatie | 🏢 | pas relevant met AI-functies |
| AI11 | Transparantie over gebruikte datasets en datakwaliteit | 🏢 | pas relevant met AI-functies |
| AI12 | Ondersteunen van audittrail voor AI-functionaliteiten | 🏢 | pas relevant met AI-functies |
| AI13 | Ondersteunen van audits en onafhankelijke toetsing | 🏢 | pas relevant met AI-functies |
| AI14 | Melden van beveiligingsincidenten en AI-gerelateerde risico's | 🏢 | pas relevant met AI-functies |
| AI15 | Informeren over wijzigingen in AI-functionaliteiten | 🏢 | pas relevant met AI-functies |
| AI16 | Beschikbaar stellen van documentatie en opleidingen voor AI-functionaliteiten | 🏢 | pas relevant met AI-functies |

### Informatiebeheer

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| IB1 | Kunnen toekennen van unieke persistente identificatiekenmerken | ✅ | stabiele URI per resource |
| IB2 | Ondersteunen van bewaartermijnen conform de selectielijst | 🟡 | bewaartermijn per zaak; selectielijst niet gekoppeld |
| IB3 | Kunnen koppelen van bewaartermijnen aan resultaattypen | ❌ |  |
| IB4 | Kunnen automatisch vastleggen van bewaartermijnen | 🟡 |  |
| IB5 | Kunnen wijzigen van bewaartermijnen door geautoriseerde gebruikers | 🟡 |  |
| IB6 | Kunnen toepassen van afwijkende vertrouwelijkheidsniveaus binnen dossiers | ❌ |  |
| IB7 | Kunnen berekenen van vernietigings- en overbrengingsdata | 🟡 |  |
| IB8 | Ondersteunen van geautomatiseerde vernietiging op basis van bewaartermijnen | 🟡 | vernietigingslijst; automatisch vernietigen na akkoord |
| IB9 | Kunnen opstellen van conceptvernietigingslijsten | ✅ | vernietigingslijst |
| IB10 | Kunnen filteren van vernietigingslijsten. | 🟡 |  |
| IB11 | Kunnen uitvoeren van vernietigingen op basis van vernietigingslijsten | ✅ |  |
| IB12 | Kunnen geautomatiseerd uitvoeren van vernietigingsprocessen | 🟡 |  |
| IB13 | Kunnen exporteren van archiefwaardige documenten en metadata | ❌ | geen export naar e-depot |
| IB14 | Kunnen exporteren van MDTO-conforme metadata | ❌ | geen MDTO |
| IB15 | Kunnen exporteren van gerelateerde objectgegevens | ❌ |  |
| IB16 | Kunnen exporteren van documenten in duurzame bestandsformaten | ❌ |  |
| IB17 | Kunnen exporteren op basis van open standaarden | 🟡 | CloudEvents, JSON |
| IB18 | Kunnen uitvoeren van archiefcontroles tijdens de procesvoering | ❌ |  |
| IB19 | Kunnen configureren van archiefcontroletaken | ❌ |  |
| IB20 | Kunnen uitvoeren van archiefcontroles op nieuwe registraties | ❌ |  |
| IB21 | Kunnen uitvoeren van archiefcontroles op afgesloten registraties | ❌ |  |
| IB22 | Kunnen genereren van archiefkwaliteitsrapportages | ❌ |  |
| IB23 | Kunnen signaleren van ontbrekende relaties met personen en organisaties | ❌ |  |
| IB24 | Kunnen vastleggen van archiefstatussen | ❌ |  |

### Koppelingen

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| KOP1 | Gebruik van de gemeentelijke integratielaag | 🏢 | architectuurkeuze bij implementatie |
| KOP2 | Ondersteunen van beheerbare en toetsbare koppelingen buiten het gemeentelijk netwerk | 🏢 |  |
| KOP3 | Ondersteunen van verplichte koppelingen en standaarden | 🟡 | BRP (fictief) en BAG; overige basisregistraties niet |
| KOP4 | Ondersteunen van verplichte koppelingen en standaarden | 🟡 | OIDC werkt; Entra ID niet getest |
| KOP5 | Ondersteunen van verplichte koppelingen en standaarden | 🟡 | Notificaties en Documenten; Catalogi, Zaken, Besluiten als façade niet |
| KOP6 | Ondersteunen van verplichte koppelingen en standaarden | 🟡 | DSO-LV gekoppeld: verzoeken, samenwerken en DROP (docs/dso.md), getest tegen een fictief DSO-LV; STAM/ebMS en de pre-productieomgeving nog niet |
| KOP7 | Toepassen van REST API's bij ontbreken van standaarden | ✅ |  |
| KOP8 | Beschikken over volledig gedocumenteerde koppelvlakken | ✅ | OpenAPI per profiel |
| KOP9 | Koppelen met financieel systeem Unit4 ERPx | ❌ |  |
| KOP10 | Ondersteunen van Single Sign-On en veilige authenticatie | 🟡 | OIDC; attributen voor Entra niet ingericht |
| KOP11 | Ondersteunen van actuele landelijke standaarden & Tijdig implementeren van nieuwe versies van standaarden | 🏢 |  |
| KOP12 | Ondersteunen van e-mailverkeer conform gemeentelijke architectuur en beveiligingsrichtlijnen | ❌ | mail gaat via een consumer; geen mTLS-gateway |
| KOP13 | Testen en accepteren van koppelingen vóór ingebruikname | 🏢 |  |
| KOP14 | Kunnen volgen van natuurlijke personen gedurende de looptijd van een zaak | ❌ |  |
| KOP15 | Ondersteunen van communicatie via MijnOverheid Berichtenbox | ❌ | geen Berichtenbox; berichten via eigen portaal (lab MijnBerichten) |
| KOP16 | Ondersteunen van gegevensontsluiting via ZGW-API's | ❌ | geen ZGW-façade voor lezen |

### Implementatie

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| IMP1 | Volledig implementeren en tijdig beschikbaar stellen van de toepassing | 🏢 |  |
| IMP2 | Tijdige start van het implementatietraject | 🏢 |  |
| IMP3 | Ondersteunen van een hypercare-periode na livegang | 🏢 |  |

### Ondersteuning (SLA)

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| OND1 | Voldoen aan de overeengekomen Service Level Agreement (SLA) | 🏢 |  |
| OND2 | Uitvoeren van technisch beheer van de toepassing | 🏢 |  |
| OND3 | Uitvoeren van onderhoud buiten kantooruren | 🏢 |  |
| OND4 | Tijdig beschikbaar stellen van wettelijke wijzigingen | 🏢 |  |
| OND5 | Single Point of Contact voor dienstverlening | 🏢 |  |

### Exitplan

| Kenmerk | Eis | Stand | Toelichting |
|---|---|---|---|
| EXT1 | Vaststellen en uitvoeren van een exitstrategie | 🏢 |  |
| EXT2 | Kosteloos beschikbaar stellen van gegevens bij beëindiging van de overeenkomst | ✅ | alles is exporteerbaar als events |

### Programma van wensen (gunningscriterium C, 25%)

| Kenmerk | Eis | Punten | Stand | Toelichting |
|---|---|---|---|---|
| WNS1 | Zichtbaar maken van ontvangen adviezen | 1 | ✅ | melding bij ontvangen advies |
| WNS2 | Ondersteunen van vervanging bij signaleringen | 0.25 | ✅ | afwezigheid met vervanger (werkplek) |
| WNS3 | Inzichtelijke en filterbare persoonlijk dashboard | 0.25 | 🟡 | werkplek-overzicht; kengetallen niet |
| WNS4 | Inzichtelijk maken van de geldigheid van beschikkingen | 0.5 | ❌ |  |
| WNS5 | Ondersteunen van vrij in te richten gegevensvelden | 0.25 | 🟡 | profielen zijn uitbreidbaar; niet door een beheerder in een scherm |
| WNS6 | Integraal zaakoverzicht in één zaakscherm | 0.25 | ✅ | zaakpagina met alles in een tijdlijn |
| WNS7 | Het kunnen zoeken en raadplegen van zaken op een kaartlaag | 0.25 | ✅ | kaart met filters (werkplek) |
| WNS8 | Ondersteunen van AI-functionaliteiten | 0.5 | ❌ | voorbereid in diensten/context.mjs |
| WNS9 | Configureren van aanvullende gegevensvelden | 0.25 | 🟡 | zie WNS5 |
| WNS10 | Visueel modelleren en beheren van procesflows | 1 | ❌ |  |
| WNS11 | Hergebruiken van taken, workflows en procesconfiguraties | 0.75 | 🟡 | gedeelde modules (toetsen, betaling); kopiëren van een workflow niet |
| WNS12 | Kunnen toepassen van versiebeheer op configuraties | 1 | 🟡 | versies van legesverordening en sjablonen; herstellen niet |
| WNS13 | Configureren van proceslogica via een low-code/no-code omgeving | 0.25 | ❌ |  |
| WNS14 | Kunnen monitoren van de beschikbaarheid en status van koppelingen | 0.25 | 🟡 | `GET /dso/status` en het berichtenlog; nog geen overzicht van alle koppelingen |
| WNS15 | Inzichtelijk kunnen maken van effectieve autorisaties | 0.25 | 🟡 | "Bekijk als" en "Wat ziet wie?" in de beheer-UI |
| WNS16 | Inzicht bieden in impact van configuratiewijzigingen | 0.25 | ❌ |  |
| WNS17 | Kunnen auditen van gegevens- en configuratiewijzigingen | 0.25 | ✅ | elke wijziging is een event met actor en tijd |
| WNS18 | Herbruikbare proces bibliotheek | 0.25 | 🟡 | gedeelde modules |
| WNS19 | Beheerst in gebruik kunnen nemen van nieuwe functionaliteit | 1 | ❌ |  |
| WNS20 | Kunnen raadplegen van beheerinformatie over de werking van de toepassing | 0.25 | 🟡 | /health, /metrics, drukte |
| WNS21 | Ondersteunen van geautomatiseerde procesgestuurde communicatie | 0.75 | 🟡 | berichten vanuit de module bij elke stap; door beheer instelbaar niet |
| WNS22 | Inzicht in samenhang en geldigheid van Wkb-gerelateerde zaken | 0.25 | ❌ |  |
| WNS23 | Overzichtelijk tonen van opmerkingen uit adviesaanvragen | 0.25 | ❌ |  |
| WNS24 | Kunnen samenstellen van eigen rapportages | 0.25 | 🟡 | /query; geen rapportbouwer |
| WNS25 | Kunnen berekenen van de bouwkosten | 0.25 | ❌ |  |
| WNS26 | Kunnen opvragen van informatieproducten uit het monumentenregister bij de Rijksdienst voor het Cultureel Erfgoed | 0.25 | 🟡 | monumentstatus uit de BAG-stand-in; RCE-koppeling niet |
| WNS27 | Ondersteunen van bulkgewijze herverdeling van werkvoorraden | 0.25 | ✅ | bulk toewijzen |
| WNS28 | Kunnen verzenden en registreren van e-mailberichten vanuit de zaak. | 0.5 | ❌ |  |
| WNS29 | Verzenden van zaakgebonden correspondentie vanuit de applicatie | 0.25 | 🟡 | brieven uit sjablonen; ondertekenen en stempelen niet |
| WNS30 | Automatisch verzenden van ontvangstbevestigingen | 1 | ✅ | bij elke aanvraag |
| WNS31 | Kunnen opstellen van een legesbeschikking | 0.25 | 🟡 | leges-specificatie in het besluit; aparte legesbeschikking niet |
| WNS32 | Kunnen agenderen van een adviesvraag aan de Gemeenteraad | 0.25 | ❌ |  |
| WNS33 | Kunnen stempelen van documenten | 1 | ❌ |  |
| WNS34 | Ondertekenen van documenten vanuit de applicatie | 0.5 | ❌ |  |
| WNS35 | Ondersteunen van overleg- en agendafunctionaliteit | 0.25 | ❌ |  |
| WNS36 | Ondersteunen van statusinformatie via Lopende Zaken | 0.5 | 🟡 | Mijn Overheid-demo met zaken; Lopende Zaken niet gekoppeld |
| WNS37 | Kunnen groeperen en raadplegen van gerelateerde zaken binnen een overkoepelend dossier, object of locatie. | 0.25 | 🟡 | per adres via vraag voorbereiding |
| WNS38 | Kunnen aanpassen van documentnamen | 0.5 | ❌ |  |
| WNS39 | Kunnen raadplegen van technische tekeningen en andere grafische documenten binnen de applicatie. | 0.25 | ❌ |  |
| WNS40 | Kunnen beheren van concept- en definitieve documentversies binnen één documentregistratie. | 1 | ❌ |  |
| WNS41 | Kunnen vastleggen van aanvullende zaakactiviteiten in de tijdlijn van een zaak. | 0.5 | ✅ | notities in de tijdlijn |
| WNS42 | Kunnen uitzetten en ontvangen van adviezen van interne en externe partners | 1 | 🟡 | extern advies via samenwerkingsruimte als stand-in; per e-mail niet |
| WNS43 | Inzicht kunnen bieden in verleende en geldige vergunningen voor handhavers (BOA's) | 0.25 | 🟡 | /query met leesregel voor BOA kan; geen standaardkoppeling |
| WNS44 | Kunnen registreren van sancties in de WKPB | 0.15 | ❌ |  |
| WNS45 | Kunnen ondersteunen van de Landelijke Handhavingsstrategie Omgevingsrecht (LHSO) | 0.2 | ✅ | interventievoorstel uit de LHSO-matrix |
| WNS46 | Registreren van meerdere overtreders binnen één zaak | 0.25 | ✅ | meerdere overtreders, ieder een eigen besluit |
| WNS47 | Ondersteunen van fijnmazige autorisaties | 1 | ✅ | lezen, aanmaken, schrijven per type en per handeling |
| WNS48 | Ondersteunen van vertrouwelijkheidscategorieën en rolgebaseerde autorisaties | 0.25 | 🟡 | velden afschermen per rol; vertrouwelijkheidsniveaus niet |
| WNS49 | Beschikken over een managementdashboard | 0.25 | ❌ |  |
| WNS50 | De ICT-oplossing ondersteunt het registreren en beheren van Wkpb-beperkingen ten behoeve van opname in de BRK-PB. | 0.25 | ❌ |  |
| WNS51 | Ondersteunen van meerdere behandelaars per zaak | 0.15 | 🟡 | adviseurs en behandelaar per taak |
| WNS52 | Kunnen ondersteunen van anonimisering van documenten | 1 | ❌ |  |
| WNS53 | Ontkoppelbare zaak- en documentvoorziening | 1 | 🟡 | Documenten API-koppeling; zaken naar ZGW nog niet |
| WNS54 | Ondersteunen van BIM-visualisatie | 0.25 | ❌ |  |
| WNS55 | Kunnen zetten van digitale handtekeningen in de mobiele toezicht toepassing. | 0.1 | 🟡 | handtekening bij het rapport |
| WNS56 | Kunnen starten van een zaak vanuit de mobiele toezicht toepassing. | 0.1 | ✅ | controle ter plaatse starten |
| WNS57 | Kunnen werken in de mobiele toezicht toepassing en backoffice toepassing. | 0.15 | ✅ | zelfde data, live |
| WNS58 | Kunnen raadplegen van bouwkundige documenten en BIM-modellen in de mobiele toezicht toepassing. | 0.2 | ❌ |  |
| WNS59 | Behouden van de originele kwaliteit van foto's in inspectierapporten in de mobiele toezicht toepassing. | 0.2 | ✅ | foto's niet hercomprimeerd, met afmetingen |
