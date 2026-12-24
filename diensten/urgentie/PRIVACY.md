# Privacyoverzicht: Voorrang op een woning

Gegenereerd door `node diensten/privacy.mjs urgentie` uit het profiel `nl.vng.urgentie` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Aanvraag urgentie | `aanvrager` | Identificerend |  | 5 jaar na afgesloten |
| Aanvraag urgentie | `situatie` | Gezondheid | **art. 9** | 5 jaar na afgesloten |
| Aanvraag urgentie | `antwoorden` | Financieel |  | 5 jaar na afgesloten |
| Aanvraag urgentie | `intake` | Gezondheid | **art. 9** | 5 jaar na afgesloten |
| Aanvraag urgentie | `advies` | Gezondheid | **art. 9** | 5 jaar na afgesloten |
| Aanvraag urgentie | `besluit` | Gezondheid | **art. 9** | 5 jaar na afgesloten |
| Urgentieverklaring | `aanvrager` | Identificerend |  | 5 jaar na afgesloten |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Urgentie aanvragen | `actor('rol') = 'inwoner'` | `categorie`, `woontHier`, `zelfOplossen`, `zelfVeroorzaakt`, `inkomen`, `dakloosBinnen`, `situatie`, `huishouden`, `toestemmingDelen` (niets anders) |
| Gegevens opvragen | `actor('rol') = 'medewerker' AND actor('team') = 'wonen'` | `wat` (niets anders) |
| Gegevens aanvullen | `aanvrager = actor()` | `toelichting`, `bijlagen` (niets anders) |
| Leges betaald | `actor('rol') = 'systeem'` | niets |
| Niet betaald: aanvraag vervalt | `actor('rol') = 'systeem'` | niets |
| Termijn verlengen | `actor('rol') = 'medewerker' AND actor('team') = 'wonen'` | `motivering` (niets anders) |
| Intakegesprek vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'wonen'` | `verslag`, `noodzaak`, `voorstel` (niets anders) |
| Advies geven | `actor('rol') = 'medewerker' AND actor('team') = 'urgentiecommissie'` | `advies`, `motivering` (niets anders) |
| Beslissen over urgentie | `actor('rol') = 'medewerker' AND actor('team') = 'wonen'` | `toekennen`, `motivering`, `hardheid`, `woningtype`, `kamers`, `wijken` (niets anders) |
| Aanvraag intrekken | `aanvrager = actor()` | niets |
| Aangeboden woning vastleggen | `actor('rol') = 'corporatie'` | `woning`, `passend`, `uitkomst`, `reden` (niets anders) |
| Verlenging vragen | `aanvrager = actor()` | `reacties` (niets anders) |
| Beslissen over verlenging | `actor('rol') = 'medewerker' AND actor('team') = 'wonen'` | `verlengen`, `motivering` (niets anders) |
| Verklaring intrekken | `actor('rol') = 'medewerker' AND actor('team') = 'wonen'` | `motivering` (niets anders) |
| Verklaring vervallen | `actor('rol') = 'systeem'` | niets |

## Wie ziet wat, en waarom

### Eigen zaak volgen

De inwoner ziet de eigen zaak.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en Huisvestingswet 2014, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Aanvraag urgentie** waar `aanvrager = actor()`: alles: `nummer`, `aanvrager`, `categorie`, `geheim`, `situatie` (art. 9), `antwoorden`, `huishouden`, `toestemmingDelen`, `ingediend`, `beslisTot`, `restDagen`, `gevraagd`, `intake` (art. 9), `advies` (art. 9), `behandelaar`, `besluit` (art. 9), `verlengd`, `status`, `team`, `afgesloten`
- **Urgentieverklaring** waar `aanvrager = actor()`: alles: `zaak`, `aanvrager`, `nummer`, `zoekprofiel`, `van`, `tot`, `uiterlijk`, `weigeringen`, `reacties`, `delen`, `status`, `reden`, `afgesloten`

### Urgentie beoordelen

Het team ziet het hele dossier.

- **Werkstap**: `urgentie` (verwerking https://example.org/demodam/verwerkingen/urgentie)
- **Wie**: `actor('team') = 'wonen'`
- **Grondslag**: Huisvestingswet 2014 art. 12 en 13, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Aanvraag urgentie** waar `true`: alles: `nummer`, `aanvrager`, `categorie`, `geheim`, `situatie` (art. 9), `antwoorden`, `huishouden`, `toestemmingDelen`, `ingediend`, `beslisTot`, `restDagen`, `gevraagd`, `intake` (art. 9), `advies` (art. 9), `behandelaar`, `besluit` (art. 9), `verlengd`, `status`, `team`, `afgesloten`
- **Urgentieverklaring** waar `true`: alles: `zaak`, `aanvrager`, `nummer`, `zoekprofiel`, `van`, `tot`, `uiterlijk`, `weigeringen`, `reacties`, `delen`, `status`, `reden`, `afgesloten`

### Advies geven

De commissie ziet het dossier voor het advies.

- **Werkstap**: `urgentiecommissie` (verwerking https://example.org/demodam/verwerkingen/urgentie)
- **Wie**: `actor('team') = 'urgentiecommissie'`
- **Grondslag**: Huisvestingswet 2014 art. 13, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Aanvraag urgentie** waar `true`: alles: `nummer`, `aanvrager`, `categorie`, `geheim`, `situatie` (art. 9), `antwoorden`, `huishouden`, `toestemmingDelen`, `ingediend`, `beslisTot`, `restDagen`, `gevraagd`, `intake` (art. 9), `advies` (art. 9), `behandelaar`, `besluit` (art. 9), `verlengd`, `status`, `team`, `afgesloten`

### Woningen toewijzen

De corporatie ziet profiel en geldigheid, niet de reden van de urgentie.

- **Werkstap**: `corporatie` (verwerking https://example.org/demodam/verwerkingen/urgentie)
- **Wie**: `actor('rol') = 'corporatie'`
- **Grondslag**: Toestemming, AVG art. 6 lid 1 onder a, nog te toetsen
- **Urgentieverklaring** waar `delen = true`: `nummer`, `aanvrager`, `zoekprofiel`, `van`, `tot`, `weigeringen`, `reacties`, `delen`, `status`

### Een statusvraag beantwoorden

Het KCC ziet status en termijn, en niets van een afgeschermd dossier.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Aanvraag urgentie** waar `geheim = false AND aanvrager = actor('contactPersoon')`: `nummer`, `status`, `ingediend`, `beslisTot`

## Matrix: veld per werkstap

**Aanvraag urgentie**

| Veld | mijn-zaken | urgentie | urgentiecommissie | statuscontact |
|---|---|---|---|---|
| `aanvrager` | ja | ja | ja |  |
| `situatie` | ja | ja | ja |  |
| `antwoorden` | ja | ja | ja |  |
| `intake` | ja | ja | ja |  |
| `advies` | ja | ja | ja |  |
| `besluit` | ja | ja | ja |  |

**Urgentieverklaring**

| Veld | mijn-zaken | urgentie | corporatie |
|---|---|---|---|
| `aanvrager` | ja | ja | ja |

## Nog open

- Eigen zaak volgen: grondslag nog niet vastgesteld ("AVG art. 15 en Huisvestingswet 2014, nog te toetsen").
- Eigen zaak volgen: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Urgentie beoordelen: grondslag nog niet vastgesteld ("Huisvestingswet 2014 art. 12 en 13, nog te toetsen").
- Urgentie beoordelen: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Advies geven: grondslag nog niet vastgesteld ("Huisvestingswet 2014 art. 13, nog te toetsen").
- Advies geven: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Woningen toewijzen: grondslag nog niet vastgesteld ("Toestemming, AVG art. 6 lid 1 onder a, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
