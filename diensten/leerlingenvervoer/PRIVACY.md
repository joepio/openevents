# Privacyoverzicht: Vervoer naar school

Gegenereerd door `node diensten/privacy.mjs leerlingenvervoer` uit het profiel `nl.vng.leerlingenvervoer` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Aanvraag leerlingenvervoer | `leerling` | Identificerend |  | 5 jaar na afgesloten |
| Aanvraag leerlingenvervoer | `naam` | Identificerend |  | 5 jaar na afgesloten |
| Aanvraag leerlingenvervoer | `ouder1` | Identificerend |  | 5 jaar na afgesloten |
| Aanvraag leerlingenvervoer | `ouder2` | Identificerend |  | 5 jaar na afgesloten |
| Aanvraag leerlingenvervoer | `gegevens` | Financieel |  | 5 jaar na afgesloten |
| Aanvraag leerlingenvervoer | `gehandicapt` | Gezondheid | **art. 9** | 5 jaar na afgesloten |
| Aanvraag leerlingenvervoer | `rekening` | Financieel |  | 5 jaar na afgesloten |
| Vervoer van een leerling | `leerling` | Identificerend |  | 5 jaar na afgesloten |
| Vervoer van een leerling | `naam` | Identificerend |  | 5 jaar na afgesloten |
| Vervoer van een leerling | `ouder1` | Identificerend |  | 5 jaar na afgesloten |
| Vervoer van een leerling | `ouder2` | Identificerend |  | 5 jaar na afgesloten |
| Vervoer van een leerling | `adressen` | Identificerend |  | 5 jaar na afgesloten |
| Vervoer van een leerling | `eigenBijdrage` | Financieel |  | 5 jaar na afgesloten |
| Declaratie van gereden kilometers | `ouder` | Identificerend |  | 7 jaar na op |
| Declaratie van gereden kilometers | `bedrag` | Financieel |  | 7 jaar na op |
| Declaratie van gereden kilometers | `rekening` | Financieel |  | 7 jaar na op |
| Afmelding van een rit | `door` | Identificerend |  | 2 jaar na op |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Leerlingenvervoer aanvragen | `actor('rol') = 'inwoner'` | `leerling`, `school`, `schooljaar`, `schoolsoort`, `afstandKm`, `gehandicapt`, `kanFietsen`, `reistijdOv`, `reistijdTaxi`, `kanBrengen`, `inkomen`, `pleegouder`, `dichterbij`, `schema`, `rekening` (niets anders) |
| Gegevens opvragen | `actor('rol') = 'medewerker' AND actor('team') = 'leerlingenvervoer'` | `wat` (niets anders) |
| Gegevens aanvullen | `ouder1 = actor() OR ouder2 = actor()` | `schoolsoort`, `afstandKm`, `gehandicapt`, `kanFietsen`, `reistijdOv`, `reistijdTaxi`, `kanBrengen`, `inkomen`, `pleegouder`, `dichterbij` (niets anders) |
| Termijn verlengen | `actor('rol') = 'medewerker' AND actor('team') = 'leerlingenvervoer'` | `motivering` (niets anders) |
| Besluiten over leerlingenvervoer | `actor('rol') = 'medewerker' AND actor('team') = 'leerlingenvervoer'` | `wijze`, `begeleiding`, `vervoerder`, `motivering`, `afwijken` (niets anders) |
| Aanvraag intrekken | `ouder1 = actor() OR ouder2 = actor()` | niets |
| Rit afmelden | `ouder1 = actor() OR ouder2 = actor()` | `datum`, `deel` (niets anders) |
| Schema aanpassen | `ouder1 = actor() OR ouder2 = actor() OR (actor('rol') = 'medewerker' AND actor('team') = 'leerlingenvervoer')` | `schema`, `vanaf` (niets anders) |
| Kilometers declareren | `ouder1 = actor() OR ouder2 = actor()` | `maand`, `dagen`, `rekening` (niets anders) |
| Incident in de taxi melden | `actor('rol') = 'vervoerder' AND vervoerder = actor('vervoerder')` | `wat`, `op` (niets anders) |
| Vervoer tijdelijk stoppen | `actor('rol') = 'medewerker' AND actor('team') = 'leerlingenvervoer'` | `tot`, `motivering` (niets anders) |
| Vervoer hervatten | `actor('rol') = 'systeem'` | niets |
| Vervoer beëindigen | `(actor('rol') = 'medewerker' AND actor('team') = 'leerlingenvervoer') OR actor('rol') = 'systeem'` | `reden` (niets anders) |

## Wie ziet wat, en waarom

### Eigen zaak volgen

Beide ouders zien het schema; elke ouder ziet alleen de eigen declaraties.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en gemeentelijke verordening, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Aanvraag leerlingenvervoer** waar `ouder1 = actor() OR ouder2 = actor()`: alles: `nummer`, `leerling`, `naam`, `ouder1`, `ouder2`, `school`, `schooljaar`, `gegevens`, `gehandicapt` (art. 9), `schema`, `rekening`, `samenloop`, `aangevraagd`, `beslisTot`, `verdaagd`, `uitkomst`, `status`, `team`, `gevraagd`, `afgesloten`
- **Vervoer van een leerling** waar `ouder1 = actor() OR ouder2 = actor()`: alles: `zaak`, `leerling`, `naam`, `ouder1`, `ouder2`, `school`, `wijze`, `begeleiding`, `afstandKm`, `schema`, `adressen`, `vervoerder`, `van`, `tot`, `eigenBijdrage`, `gedrag`, `geschorstTot`, `teLaat`, `status`, `afgesloten`
- **Afmelding van een rit** waar `ouder1 = actor() OR ouder2 = actor()`: alles: `zaak`, `vervoer`, `vervoerder`, `datum`, `deel`, `opTijd`, `door`, `op`
- **Declaratie van gereden kilometers** waar `ouder = actor()`: alles: `zaak`, `vervoer`, `ouder`, `maand`, `dagen`, `bedrag`, `rekening`, `op`

### Recht op vervoer beoordelen

Het team ziet aanvraag, vervoer en declaraties.

- **Werkstap**: `leerlingenvervoer` (verwerking https://example.org/demodam/verwerkingen/leerlingenvervoer)
- **Wie**: `actor('team') = 'leerlingenvervoer'`
- **Grondslag**: WPO art. 4 en verordening, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Aanvraag leerlingenvervoer** waar `true`: alles: `nummer`, `leerling`, `naam`, `ouder1`, `ouder2`, `school`, `schooljaar`, `gegevens`, `gehandicapt` (art. 9), `schema`, `rekening`, `samenloop`, `aangevraagd`, `beslisTot`, `verdaagd`, `uitkomst`, `status`, `team`, `gevraagd`, `afgesloten`
- **Vervoer van een leerling** waar `true`: alles: `zaak`, `leerling`, `naam`, `ouder1`, `ouder2`, `school`, `wijze`, `begeleiding`, `afstandKm`, `schema`, `adressen`, `vervoerder`, `van`, `tot`, `eigenBijdrage`, `gedrag`, `geschorstTot`, `teLaat`, `status`, `afgesloten`
- **Afmelding van een rit** waar `true`: alles: `zaak`, `vervoer`, `vervoerder`, `datum`, `deel`, `opTijd`, `door`, `op`
- **Declaratie van gereden kilometers** waar `true`: alles: `zaak`, `vervoer`, `ouder`, `maand`, `dagen`, `bedrag`, `rekening`, `op`

### Leerlingen vervoeren

De vervoerder ziet naam, adressen, school en schema van de eigen leerlingen.

- **Werkstap**: `vervoerder` (verwerking https://example.org/demodam/verwerkingen/leerlingenvervoer)
- **Wie**: `actor('rol') = 'vervoerder'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Vervoer van een leerling** waar `vervoerder = actor('vervoerder')`: `naam`, `school`, `begeleiding`, `schema`, `adressen`, `vervoerder`, `van`, `tot`, `gedrag`, `geschorstTot`, `status`
- **Afmelding van een rit** waar `vervoerder = actor('vervoerder')`: alles: `zaak`, `vervoer`, `vervoerder`, `datum`, `deel`, `opTijd`, `door`, `op`

### Een statusvraag beantwoorden

Het KCC ziet nummer, status en termijn, niet de inhoud.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Aanvraag leerlingenvervoer** waar `ouder1 = actor('contactPersoon')`: `nummer`, `status`, `school`, `schooljaar`, `beslisTot`

## Matrix: veld per werkstap

**Aanvraag leerlingenvervoer**

| Veld | mijn-zaken | leerlingenvervoer | statuscontact |
|---|---|---|---|
| `leerling` | ja | ja |  |
| `naam` | ja | ja |  |
| `ouder1` | ja | ja |  |
| `ouder2` | ja | ja |  |
| `gegevens` | ja | ja |  |
| `gehandicapt` | ja | ja |  |
| `rekening` | ja | ja |  |

**Vervoer van een leerling**

| Veld | mijn-zaken | leerlingenvervoer | vervoerder |
|---|---|---|---|
| `leerling` | ja | ja |  |
| `naam` | ja | ja | ja |
| `ouder1` | ja | ja |  |
| `ouder2` | ja | ja |  |
| `adressen` | ja | ja | ja |
| `eigenBijdrage` | ja | ja |  |

**Declaratie van gereden kilometers**

| Veld | mijn-zaken | leerlingenvervoer |
|---|---|---|
| `ouder` | ja | ja |
| `bedrag` | ja | ja |
| `rekening` | ja | ja |

**Afmelding van een rit**

| Veld | mijn-zaken | leerlingenvervoer | vervoerder |
|---|---|---|---|
| `door` | ja | ja | ja |

## Nog open

- Eigen zaak volgen: grondslag nog niet vastgesteld ("AVG art. 15 en gemeentelijke verordening, nog te toetsen").
- Eigen zaak volgen: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Recht op vervoer beoordelen: grondslag nog niet vastgesteld ("WPO art. 4 en verordening, nog te toetsen").
- Recht op vervoer beoordelen: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Leerlingen vervoeren: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
