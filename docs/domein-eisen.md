# Wat gemeenten vragen: sociaal domein, evenementen, burgerzaken en klachten

Net als [VTH-eisen](vth-eisen.md) een levende checklist, nu voor zeven andere processen. De eisen komen uit openbare stukken op TenderNed. Het doel is niet inschrijven, maar weten wat een gemeente van zo'n systeem verwacht en dat in OpenEvents bouwen. Dit is een selectie van eisen aan het proces, in eigen woorden; de volledige lijsten staan in de stukken zelf.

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

Voor leerplicht vonden we een aanbesteding van Amsterdam ([379960](https://www.tenderned.nl/aankondigingen/overzicht/379960), mei 2025) zonder openbare stukken. [Leerplicht](../diensten/leerplicht/) steunt daarom op de wet en op gemeentelijke instructies.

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
| Perceel 2: Wmo en jeugd | 🟡 | module `wmo`; jeugd niet |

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

## Wat de zeven samen laten zien

- **Berichten lekken.** Elke medewerker kan `openevents.bericht` lezen, ook als de zaak zelf voor die persoon dicht is. Voor notities en documenten geldt hetzelfde, en het KCC ziet alle taken. In berichten aan inwoners staan daarom geen bedragen of redenen. Dat is een lapmiddel: het onderwerp verraadt nog dat iemand schuldhulp of bijstand heeft, brieven aan schuldeisers noemen hun bedrag, en de gedeelde modules betaling en uitbetaling noemen het bedrag ook. De goede oplossing zit in de kern: een leesregel op berichten, taken, notities en documenten die de zaak volgt.
- **Een geheim deel is een eigen resource,** geen verborgen veld. Dat werkt voor het politieadvies en zou ook voor een handhavingsonderzoek werken.
- **Terugwerkende kracht hoort in het model.** Per maand een specificatie die opnieuw kan worden uitgerekend is eenvoudiger dan correctieboekingen.
- **Belastende stappen wachten op een mens.** De module rekent en stelt voor; terugvorderen, beboeten, weigeren en beëindigen doet een medewerker met een motivering.
- **Koppelingen zijn het grootste gat:** SUWI, Inlichtingenbureau, vtlb-calculator, DUO en Halt.
