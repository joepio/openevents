# Wat gemeenten vragen, per domein

Net als [VTH-eisen](vth-eisen.md) een levende checklist, nu voor negentien andere processen. De eisen komen uit openbare stukken op TenderNed, aangevuld met gemeentelijke verordeningen en uitleg van de Rijksoverheid en de VNG. Het doel is niet inschrijven, maar weten wat een gemeente van zo'n systeem verwacht en dat in OpenEvents bouwen. Dit is een selectie van eisen aan het proces, in eigen woorden; de volledige lijsten staan in de stukken zelf.

**Stand bijgewerkt:** 24 december 2026.

✅ werkt, met een scenario · 🟡 deels · ❌ nog niet

| Uitvraag | Publicatie | Gebruikt voor |
|---|---|---|
| Gemeente Gouda, software schuldhulpverlening | [378247](https://www.tenderned.nl/aankondigingen/overzicht/378247), mei 2025 | [schuldhulp](../diensten/schuldhulp/) |
| Gemeente Almere, vroegsignalering schulden | [422408](https://www.tenderned.nl/aankondigingen/overzicht/422408), april 2026 | [vroegsignalering](../diensten/vroegsignalering/) |
| Gemeente Rijswijk, sociaal domein | [430137](https://www.tenderned.nl/aankondigingen/overzicht/430137), juni 2026 | [bijstand](../diensten/bijstand/) |
| Veiligheidsregio Groningen, evenementenadvisering (marktconsultatie) | [439888](https://www.tenderned.nl/aankondigingen/overzicht/439888), september 2026 | [evenementen](../diensten/evenementen/) |
| Gemeente Venlo, klachtenafhandeling (marktconsultatie) | [261789](https://www.tenderned.nl/aankondigingen/overzicht/261789), mei 2022 | [klachten](../diensten/klachten/) |
| Gemeente Noordwijk, burgerzakenapplicatie | [358740](https://www.tenderned.nl/aankondigingen/overzicht/358740), november 2024 | [trouwen](../diensten/trouwen/) |
| Gemeente Vlaardingen, burgerzakensysteem | [341211](https://www.tenderned.nl/aankondigingen/overzicht/341211), juni 2024 | [trouwen](../diensten/trouwen/) |
| Gemeente Dijk en Waard, sociaal domein (marktverkenning) | [289848](https://www.tenderned.nl/aankondigingen/overzicht/289848), februari 2023 | [jeugdhulp](../diensten/jeugdhulp/), [leerlingenvervoer](../diensten/leerlingenvervoer/) |
| Holland Rijnland, urgentiesysteem | [425958](https://www.tenderned.nl/aankondigingen/overzicht/425958), mei 2026 | [urgentie](../diensten/urgentie/) |
| Gemeente Helmond, belastingapplicatie | [396950](https://www.tenderned.nl/aankondigingen/overzicht/396950), oktober 2025 | [woz](../diensten/woz/) |
| Gemeente Peel en Maas, milieupas | [368155](https://www.tenderned.nl/aankondigingen/overzicht/368155), februari 2025 | [afval](../diensten/afval/) |
| HLTsamen en andere, aansprakelijkheidsverzekering | [444196](https://www.tenderned.nl/aankondigingen/overzicht/444196), 2026 | [schade](../diensten/schade/) |

Voor leerplicht vonden we een aanbesteding van Amsterdam ([379960](https://www.tenderned.nl/aankondigingen/overzicht/379960), mei 2025) zonder openbare stukken. [Leerplicht](../diensten/leerplicht/) steunt daarom op de wet en op gemeentelijke instructies.

Vijf andere diensten steunen op verordeningen en uitleg, niet op een uitvraag: [inburgering](../diensten/inburgering/), [minima](../diensten/minima/), [horeca](../diensten/horeca/), [begraven](../diensten/begraven/) en [avgverzoek](../diensten/avgverzoek/). [Geboorte](../diensten/geboorte/) volgt vooral de uitleg van de Rijksoverheid; digitale aangifte komt ook terug in de uitvragen van Noordwijk en Vlaardingen. De bronnen staan per dienst in `juridisch.json`.

## Alle domeinen op een rij

| Domein | In OpenEvents | Ontbreekt nog |
|---|---|---|
| Burgerzaken | paspoort, verhuizing, trouwen, geboorte, begraven | rijbewijs, naturalisatie, briefadres, uittreksels |
| Werk en inkomen | bijstand, minima, schuldhulp, vroegsignalering, kwijtschelding, inburgering | re-integratie, IOAW en Bbz, meedoenregelingen |
| Zorg en jeugd | wmo, jeugdhulp, gpk | beschermd wonen, maatschappelijke opvang, tijdelijk huisverbod |
| Onderwijs | leerplicht, leerlingenvervoer | register kinderopvang, voorschoolse educatie, onderwijshuisvesting |
| Wonen | urgentie, omgevingsvergunning | huisvestingsvergunning, vakantieverhuur, woonoverlast |
| Openbare ruimte | openbareruimte, afval, parkeren, schade | kabels en leidingen, verkeersontheffingen, inname openbare ruimte |
| Ondernemen en veiligheid | horeca, evenementen, toezicht | exploitatievergunning, standplaatsen, kansspelen, sluiting van panden |
| Belastingen | woz, kwijtschelding | toeristenbelasting, invordering na de aanmaning |
| Subsidie, sport en cultuur | subsidie | verhuur van sportaccommodaties |
| Rechten van inwoners | bezwaar, klachten, woo, avgverzoek | nadeelcompensatie, administratief beroep, burgerinitiatief |

De bedrijfsvoering van de gemeente zelf (personeel, financiën, inkoop) en de gemeenteraad vallen buiten deze lijst.

## Schulden (Gouda, Almere)

| Eis | Stand | Hoe |
|---|---|---|
| Schuldeiser meldt pas na eigen inspanning | ✅ | `signaal.ontvangen` weigert zonder herinnering, contact, hulpverwijzing en informatie |
| Contactvorm volgens het afwegingskader (bedrag, maanden, leeftijd, herhaling) | ✅ | vraag `vroegsignalering/route`; hoe rijen samenlopen is ingevuld |
| Signaal over een bekende klant herkennen | ✅ | gaat naar het lopende traject |
| Tweede traject voor dezelfde persoon voorkomen | ✅ | geweigerd, ook voor de partner |
| Afloscapaciteit verdelen met preferente schulden | ✅ | vraag `schuldhulp/verdeling`, casus van het echtpaar als test |
| Weigering van een schuldeiser met verplichte reden | ✅ | `schuld.voorstel-beantwoord` |
| Nazorg en hercontrole plannen | ✅ | wekkers op 3, 6 en 12 maanden |
| Vrij te laten bedrag berekenen, met versies | 🟡 | bedrag en versie worden vastgelegd; de berekening niet |
| Aanlevering in bulk, landelijke monitor | ❌ | |

## Bijstand (Rijswijk, perceel 1)

| Onderdeel van de demonstratie of eis | Stand | Hoe |
|---|---|---|
| Aanvraag levensonderhoud tot besluit | ✅ | melding, zoektermijn, aanvraag, voorstel, toets |
| Vier ogen op besluit en rekeningnummer | 🟡 | besluit door een ander; het rekeningnummer komt van de inwoner en één medewerker controleert |
| Voorschotten en verrekening | ✅ | na vier weken vanzelf; verrekend bij toekenning, vordering bij afwijzing |
| Inkomsten verrekenen, wisselend per maand | ✅ | maand wacht op de opgave |
| Herberekenen met terugwerkende kracht | ✅ | nabetaling of voorgenomen terugvordering |
| Blokkeren en deblokkeren | ✅ | opschorten; aangehouden maanden worden later betaald |
| Terugvordering, inhouding, boete en maatregel | 🟡 | werkt; geen recidive en geen bruteren |
| Heronderzoek | ✅ | jaarlijks, met vervolgtaak |
| Portaal voor de inwoner | ✅ | specificaties, besluiten en taken via MijnOverheid-weergave |
| Afgeschermd onderzoek (handhaving) | ❌ | zou een eigen type met eigen leesregel worden, zoals het vertrouwelijke advies bij evenementen |
| Jaaropgave, loonheffing, CBS en Inlichtingenbureau | ❌ | |
| Perceel 2: Wmo en jeugd | 🟡 | modules `wmo` en `jeugdhulp`; geen berichten met aanbieders (iWmo, iJw) |

## Evenementen (Veiligheidsregio Groningen)

| Wens | Stand | Hoe |
|---|---|---|
| Gemeenten, politie en veiligheidsregio in dezelfde omgeving | ✅ | eigen advies en taak per dienst in dezelfde zaak |
| Kwaliteitscheck op indieningsvereisten | ✅ | direct bij indienen, ook wat er op de plattegrond moet staan |
| Doorlooptijden bewaken | ✅ | adviestermijn, beslistermijn, opschorting, een keer verdagen |
| Regionaal overzicht per gemeente en klasse | ✅ | vraag `evenementen/kalender` |
| Vertrouwelijke delen | ✅ | eigen resource, alleen voor de dienst zelf en de burgemeester |
| Organisator dient in en volgt | ✅ | zonder de adviezen |
| Veiligheidsbeeld van de regio | 🟡 | aantallen en botsingen; geen druktebeeld van hulpdiensten |
| Tekening op schaal in de applicatie | ❌ | bestand met vinklijst |

## Klachten (Venlo)

| Wens | Stand | Hoe |
|---|---|---|
| Alle kanalen in een registratie | ✅ | ook namens een inwoner door het KCC |
| Workflow met rappel | ✅ | herinnering een week vooraf en bij overschrijding |
| Collega's betrekken | ✅ | taak voor de betrokken medewerker en voor de afdeling |
| Managementinformatie en leren | ✅ | vraag `klachten/jaarverslag`, verbetering als taak |
| Bestuurlijke besluitvorming | ❌ | klacht over een bestuurder volgt een andere route |

## Trouwen (Noordwijk, Vlaardingen)

| Eis | Stand | Hoe |
|---|---|---|
| Melding door twee inwoners, elk met DigiD | ✅ | termijnen lopen pas na de tweede handtekening |
| Partnerschap omzetten | ✅ | zonder wachttijd |
| Naamgebruik kiezen | 🟡 | vastgelegd, nog niet verwerkt in de BRP |
| Trouwambtenaren en locaties als eigen tabellen | ✅ | met dagen, tijden en tarieven |
| Akten maken en versturen | ❌ | hoort in het burgerlijkestandssysteem |

## Jeugd en leerlingenvervoer (Dijk en Waard, Rijswijk perceel 2)

| Eis | Stand | Hoe |
|---|---|---|
| Gescheiden ouders zien elkaars deel niet | ✅ | elk verhaal is een eigen resource |
| Jongere van 16 of ouder tekent zelf en kiest wie meeleest | ✅ | ook voor berichten en de hulp zelf |
| Signaal ruim voor de achttiende verjaardag | ✅ | taak vanaf 17 jaar en 4 maanden |
| Woonplaatsbeginsel | 🟡 | medewerker controleert en legt vast; geen historie uit de BRP |
| Verwijzing van een arts | 🟡 | eigen handeling; geen iJw-bericht |
| Schoolvervoer met twee adressen | ✅ | schema per dagdeel, ritlijst en vergoeding per ouder |
| Afstand en reistijd berekenen | ❌ | de ouder vult die in |
| Facturen en budgetten van aanbieders | ❌ | |

## Urgentie (Holland Rijnland)

| Eis | Stand | Hoe |
|---|---|---|
| Vooraf checken of aanvragen zin heeft | ✅ | vraag `urgentie/wijzer` |
| Leges betalen voor de behandeling | ✅ | niet betaald: de aanvraag vervalt |
| Termijn stilzetten en verlengen | ✅ | bij een aanvulling, en een keer vier weken |
| Advies van een commissie | ✅ | eigen team, eigen handeling |
| Delen met corporaties na toestemming | ✅ | alleen de verklaring, nooit de reden, en nooit na geweld |
| Verlengen op zoekgedrag | ✅ | aanbod en weigeringen per verklaring |
| Koppeling met woonruimteverdeling | ❌ | de corporatie voert het aanbod zelf in |

## Belastingen (Helmond)

| Eis | Stand | Hoe |
|---|---|---|
| Bezwaar via het portaal, ook door een gemachtigde | ✅ | met machtiging en alleen het bezwaar in beeld |
| Uitstel voor het betwiste deel | ✅ | alleen het deel waar de eigenaar het mee eens is staat open |
| Opnieuw taxeren en verwerken | ✅ | de taxateur ziet geen naam; de rekening volgt de uitspraak |
| Betaalregeling | ✅ | stopt bij een gemiste termijn |
| Verminderen buiten bezwaar om | ✅ | ook als het bezwaar te laat was |
| Massaal opleggen, LV WOZ, dwanginvordering | ❌ | |

## Milieupas (Peel en Maas)

| Eis | Stand | Hoe |
|---|---|---|
| Een pas per huishouden, blokkeren en vervangen | ✅ | een nieuwe pas blokkeert de oude |
| Pas volgt een verhuizing | ✅ | de module luistert naar `verhuizing` |
| Aantal bezoeken en tarief | ✅ | rekening vanaf het vierde bezoek; aantal en tarief zijn voorbeelden |
| Slagboom, weegbrug en containers | ❌ | |

## Schadeclaims

De uitvraag van HLTsamen gaat over een verzekering, niet over software. Daaruit komt alleen de grens van € 2.500 waarboven de verzekeraar meekijkt. De rest volgt de uitleg van Den Haag.

## Wat ze samen laten zien

- **Leesrechten volgen de zaak.** Bij het bouwen bleek dat elke medewerker berichten, notities en documenten kon lezen, ook van een zaak die voor die persoon dicht is. Dat is opgelost in de kern met de regel `readable(zaak)` ([autorisatie](autorisatie.md#leesrechten-volgen-de-zaak)). Het KCC ziet bij een zaak die het maar deels mag zien nog wel dát er een bericht is, niet het onderwerp of de tekst.
- **Een geheim deel is een eigen resource,** geen verborgen veld. Dat werkt voor het politieadvies en zou ook voor een handhavingsonderzoek werken.
- **Terugwerkende kracht hoort in het model.** Per maand een specificatie die opnieuw kan worden uitgerekend is eenvoudiger dan correctieboekingen.
- **Belastende stappen wachten op een mens.** De module rekent en stelt voor; terugvorderen, beboeten, weigeren en beëindigen doet een medewerker met een motivering.
- **Koppelingen zijn het grootste gat:** SUWI, Inlichtingenbureau, vtlb-calculator, DUO, Halt, iJw en iWmo, LV WOZ, het gezagsregister en een routeplanner.
- **Een gebeurtenis werkt door.** Een verhuizing stopt een milieupas, een overlijden opent een taak voor het graf, een melding over een gat in de weg komt vanzelf bij de schadeclaim. Elke module luistert zelf; de bron weet er niets van. Bijstand en gpk reageren nog niet op een overlijden.
- **Een vraag vooraf en het besluit rekenen met dezelfde functie.** Dat werkt voor schoolvervoer, inkomenstoeslag en urgentie.
- **Bedragen, normen en een deel van de termijnen zijn voorbeelden.** Geen jurist of gemeente heeft de diensten getoetst. Artikelen die niet zelf gelezen zijn, staan in `juridisch.json` op "te verifiëren".
