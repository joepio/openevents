# Privacyoverzicht: Overlijden, uitvaart en graf

Gegenereerd door `node diensten/privacy.mjs begraven` uit het profiel `nl.vng.begraven` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Overlijden en uitvaart | `overledene` | Identificerend |  | 5 jaar na afgesloten |
| Overlijden en uitvaart | `naam` | Identificerend |  | 5 jaar na afgesloten |
| Overlijden en uitvaart | `aangever` | Identificerend |  | 5 jaar na afgesloten |
| Overlijden en uitvaart | `nabestaande` | Identificerend |  | 5 jaar na afgesloten |
| Overlijden en uitvaart | `natuurlijk` | Gezondheid | **art. 9** | 5 jaar na afgesloten |
| Graf | `rechthebbende` | Identificerend |  | 10 jaar na afgesloten |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Overlijden aangeven | `actor('rol') IN ('uitvaartondernemer','inwoner')` | `overledene`, `overledenOp`, `natuurlijk`, `nabestaande`, `soort` (niets anders) |
| Lichaam vrijgeven | `actor('rol') = 'officier'` | `toelichting` (niets anders) |
| Uitstel van de uitvaart verlenen | `actor('rol') = 'medewerker' AND actor('team') = 'burgemeester'` | `tot`, `motivering` (niets anders) |
| Verlof tot begraven of cremeren geven | `actor('rol') = 'medewerker' AND actor('team') = 'burgerzaken'` | `aktenummer` (niets anders) |
| Uitvaart boeken | `(aangever = actor() OR nabestaande = actor()) OR (actor('rol') = 'medewerker' AND actor('team') = 'begraafplaats')` | `op`, `graf`, `plek` (niets anders) |
| Uitvaart afronden | `actor('rol') = 'medewerker' AND actor('team') = 'begraafplaats'` | niets |
| Grafrecht aanvragen | `actor('rol') = 'inwoner' OR (actor('rol') = 'medewerker' AND actor('team') = 'begraafplaats')` | `nummer`, `vak`, `jaren`, `rechthebbende` (niets anders) |
| Grafrecht verlengen | `rechthebbende = actor()` | niets |
| Betaling verwerken | `actor('rol') = 'systeem'` | `voor` (niets anders) |
| Graf op een andere naam zetten | `actor('rol') = 'medewerker' AND actor('team') = 'begraafplaats'` | `naar`, `reden` (niets anders) |
| Vergunning voor een gedenkteken vragen | `rechthebbende = actor()` | `materiaal`, `hoogteCm`, `breedteCm`, `tekst` (niets anders) |
| Beslissen over een gedenkteken | `actor('rol') = 'medewerker' AND actor('team') = 'begraafplaats'` | `akkoord`, `motivering` (niets anders) |
| Einde van het grafrecht aankondigen | `actor('rol') = 'systeem'` | niets |
| Grafrecht laten vervallen | `actor('rol') = 'medewerker' AND actor('team') = 'begraafplaats'` | `motivering` (niets anders) |

## Wie ziet wat, en waarom

### Eigen zaak volgen

De nabestaande ziet de uitvaart, de rechthebbende het graf.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en Wet op de lijkbezorging, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Overlijden en uitvaart** waar `aangever = actor() OR nabestaande = actor()`: alles: `nummer`, `overledene`, `naam`, `overledenOp`, `aangever`, `nabestaande`, `natuurlijk` (art. 9), `vrijgegeven`, `soort`, `vroegst`, `uiterlijk`, `uitstelTot`, `verlof`, `uitvaart`, `op`, `graf`, `status`, `team`, `afgesloten`
- **Graf** waar `rechthebbende = actor()`: alles: `nummer`, `vak`, `rechthebbende`, `jaren`, `van`, `tot`, `lagen`, `bezet`, `voorstel`, `bedekking`, `rechthebbendeOverleden`, `medegedeeld`, `status`, `team`, `afgesloten`

### Een uitvaart regelen

De uitvaartondernemer ziet de eigen aangiften.

- **Werkstap**: `uitvaart` (verwerking https://example.org/demodam/verwerkingen/begraven)
- **Wie**: `actor('rol') = 'uitvaartondernemer'`
- **Grondslag**: Wet op de lijkbezorging, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Overlijden en uitvaart** waar `aangever = actor()`: alles: `nummer`, `overledene`, `naam`, `overledenOp`, `aangever`, `nabestaande`, `natuurlijk` (art. 9), `vrijgegeven`, `soort`, `vroegst`, `uiterlijk`, `uitstelTot`, `verlof`, `uitvaart`, `op`, `graf`, `status`, `team`, `afgesloten`

### Lichaam vrijgeven

De officier ziet de aangifte.

- **Werkstap**: `officier` (verwerking https://example.org/demodam/verwerkingen/begraven)
- **Wie**: `actor('rol') = 'officier'`
- **Grondslag**: Wet op de lijkbezorging, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Overlijden en uitvaart** waar `vrijgegeven = false`: alles: `nummer`, `overledene`, `naam`, `overledenOp`, `aangever`, `nabestaande`, `natuurlijk` (art. 9), `vrijgegeven`, `soort`, `vroegst`, `uiterlijk`, `uitstelTot`, `verlof`, `uitvaart`, `op`, `graf`, `status`, `team`, `afgesloten`

### Overlijden inschrijven

Burgerzaken ziet de aangifte.

- **Werkstap**: `overlijden` (verwerking https://example.org/demodam/verwerkingen/begraven)
- **Wie**: `actor('team') = 'burgerzaken'`
- **Grondslag**: BW boek 1 en Wet op de lijkbezorging, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Overlijden en uitvaart** waar `true`: alles: `nummer`, `overledene`, `naam`, `overledenOp`, `aangever`, `nabestaande`, `natuurlijk` (art. 9), `vrijgegeven`, `soort`, `vroegst`, `uiterlijk`, `uitstelTot`, `verlof`, `uitvaart`, `op`, `graf`, `status`, `team`, `afgesloten`

### Uitstel verlenen

De burgemeester ziet de aangifte.

- **Werkstap**: `uitstel` (verwerking https://example.org/demodam/verwerkingen/begraven)
- **Wie**: `actor('team') = 'burgemeester'`
- **Grondslag**: Wet op de lijkbezorging art. 17, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Overlijden en uitvaart** waar `true`: alles: `nummer`, `overledene`, `naam`, `overledenOp`, `aangever`, `nabestaande`, `natuurlijk` (art. 9), `vrijgegeven`, `soort`, `vroegst`, `uiterlijk`, `uitstelTot`, `verlof`, `uitvaart`, `op`, `graf`, `status`, `team`, `afgesloten`

### De begraafplaats beheren

De begraafplaats ziet uitvaart en graf, niet de doodsoorzaak.

- **Werkstap**: `begraafplaats` (verwerking https://example.org/demodam/verwerkingen/begraven)
- **Wie**: `actor('team') = 'begraafplaats'`
- **Grondslag**: Beheersverordening, nog te toetsen
- **Overlijden en uitvaart** waar `true`: `nummer`, `naam`, `nabestaande`, `soort`, `vroegst`, `uiterlijk`, `uitstelTot`, `verlof`, `uitvaart`, `op`, `graf`, `status`
- **Graf** waar `true`: alles: `nummer`, `vak`, `rechthebbende`, `jaren`, `van`, `tot`, `lagen`, `bezet`, `voorstel`, `bedekking`, `rechthebbendeOverleden`, `medegedeeld`, `status`, `team`, `afgesloten`

### Een statusvraag beantwoorden

Het KCC ziet nummer, status en termijn, niet de inhoud.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Graf** waar `rechthebbende = actor('contactPersoon')`: `nummer`, `vak`, `tot`, `status`

## Matrix: veld per werkstap

**Overlijden en uitvaart**

| Veld | mijn-zaken | uitvaart | officier | overlijden | uitstel | begraafplaats |
|---|---|---|---|---|---|---|
| `overledene` | ja | ja | ja | ja | ja |  |
| `naam` | ja | ja | ja | ja | ja | ja |
| `aangever` | ja | ja | ja | ja | ja |  |
| `nabestaande` | ja | ja | ja | ja | ja | ja |
| `natuurlijk` | ja | ja | ja | ja | ja |  |

**Graf**

| Veld | mijn-zaken | begraafplaats | statuscontact |
|---|---|---|---|
| `rechthebbende` | ja | ja |  |

## Nog open

- Eigen zaak volgen: grondslag nog niet vastgesteld ("AVG art. 15 en Wet op de lijkbezorging, nog te toetsen").
- Eigen zaak volgen: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Een uitvaart regelen: grondslag nog niet vastgesteld ("Wet op de lijkbezorging, nog te toetsen").
- Een uitvaart regelen: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Lichaam vrijgeven: grondslag nog niet vastgesteld ("Wet op de lijkbezorging, nog te toetsen").
- Lichaam vrijgeven: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Overlijden inschrijven: grondslag nog niet vastgesteld ("BW boek 1 en Wet op de lijkbezorging, nog te toetsen").
- Overlijden inschrijven: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Uitstel verlenen: grondslag nog niet vastgesteld ("Wet op de lijkbezorging art. 17, nog te toetsen").
- Uitstel verlenen: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- De begraafplaats beheren: grondslag nog niet vastgesteld ("Beheersverordening, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
