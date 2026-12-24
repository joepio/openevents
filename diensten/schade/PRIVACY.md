# Privacyoverzicht: Schade door de gemeente

Gegenereerd door `node diensten/privacy.mjs schade` uit het profiel `nl.vng.schade` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Schadeclaim | `omschrijving` (vrije tekst) | Gezondheid | **art. 9** | 7 jaar na afgesloten |
| Schadeclaim | `bedrag` | Financieel |  | 7 jaar na afgesloten |
| Schadeclaim | `getuigen` | Identificerend |  | 7 jaar na afgesloten |
| Schadeclaim | `rekening` | Financieel |  | 7 jaar na afgesloten |
| Schadeclaim | `inwoner` | Identificerend |  | 7 jaar na afgesloten |
| Schadeclaim | `voorstel` | Financieel |  | 7 jaar na afgesloten |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Schade melden | `actor('rol') = 'inwoner'` | `schadeOp`, `plek`, `lon`, `lat`, `soort`, `omschrijving`, `oorzaak`, `bedrag`, `bewijs`, `getuigen`, `eigenVerzekeraar`, `rekening` (niets anders) |
| Bewijs opvragen | `actor('rol') = 'medewerker' AND actor('team') = 'schade'` | `wat` (niets anders) |
| Bewijs aanleveren | `inwoner = actor()` | `bewijs`, `toelichting` (niets anders) |
| Onderzoek laten doen | `actor('rol') = 'medewerker' AND actor('team') = 'schade'` | `team` (niets anders) |
| Feiten van de plek vastleggen | `actor('rol') = 'medewerker' AND beheerder = actor('team')` | `gebrek`, `laatsteInspectie`, `bevindingen` (niets anders) |
| Doorgeven aan de verzekeraar | `actor('rol') = 'medewerker' AND actor('team') = 'schade'` | `polis` (niets anders) |
| Oordeel van de verzekeraar | `actor('rol') = 'verzekeraar' AND route = 'verzekeraar'` | `aansprakelijk`, `bedrag`, `motivering` (niets anders) |
| Standpunt en voorstel sturen | `actor('rol') = 'medewerker' AND actor('team') = 'schade'` | `aansprakelijk`, `bedrag`, `eigenSchuld`, `motivering` (niets anders) |
| Reageren op het voorstel | `inwoner = actor()` | `akkoord`, `toelichting` (niets anders) |
| Afsluiten na betwisting | `actor('rol') = 'medewerker' AND actor('team') = 'schade'` | `motivering` (niets anders) |
| Claim intrekken | `inwoner = actor()` | niets |

## Wie ziet wat, en waarom

### Eigen zaak volgen

De inwoner ziet de eigen zaak.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en BW boek 6, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Schadeclaim** waar `inwoner = actor()`: alles: `schadeOp`, `plek`, `lon`, `lat`, `soort`, `omschrijving` (art. 9), `oorzaak`, `bedrag`, `bewijs`, `getuigen`, `eigenVerzekeraar`, `rekening`, `nummer`, `inwoner`, `ingediend`, `reactieVoor`, `gevraagd`, `bekend`, `onderzoek`, `beheerder`, `route`, `verzekeraar`, `voorstel`, `behandelaar`, `status`, `team`, `afgesloten`

### Schadeclaims behandelen

Het schadeteam ziet de hele claim.

- **Werkstap**: `schade` (verwerking https://example.org/demodam/verwerkingen/schade)
- **Wie**: `actor('team') = 'schade'`
- **Grondslag**: AVG art. 6 lid 1 onder e en f, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Schadeclaim** waar `true`: alles: `schadeOp`, `plek`, `lon`, `lat`, `soort`, `omschrijving` (art. 9), `oorzaak`, `bedrag`, `bewijs`, `getuigen`, `eigenVerzekeraar`, `rekening`, `nummer`, `inwoner`, `ingediend`, `reactieVoor`, `gevraagd`, `bekend`, `onderzoek`, `beheerder`, `route`, `verzekeraar`, `voorstel`, `behandelaar`, `status`, `team`, `afgesloten`

### Feiten over de plek geven

De beheerder ziet plek en oorzaak, niet het bedrag, de naam of het letsel.

- **Werkstap**: `beheer` (verwerking https://example.org/demodam/verwerkingen/schade)
- **Wie**: `actor('team') <> 'schade' AND actor('rol') = 'medewerker'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Schadeclaim** waar `beheerder = actor('team')`: `nummer`, `schadeOp`, `plek`, `lon`, `lat`, `oorzaak`, `bekend`, `onderzoek`, `beheerder`, `status`

### Aansprakelijkheid beoordelen

De verzekeraar ziet alleen claims die zijn doorgegeven.

- **Werkstap**: `verzekeraar` (verwerking https://example.org/demodam/verwerkingen/schade)
- **Wie**: `actor('rol') = 'verzekeraar'`
- **Grondslag**: AVG art. 6 lid 1 onder f, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Schadeclaim** waar `route = 'verzekeraar'`: alles: `schadeOp`, `plek`, `lon`, `lat`, `soort`, `omschrijving` (art. 9), `oorzaak`, `bedrag`, `bewijs`, `getuigen`, `eigenVerzekeraar`, `rekening`, `nummer`, `inwoner`, `ingediend`, `reactieVoor`, `gevraagd`, `bekend`, `onderzoek`, `beheerder`, `route`, `verzekeraar`, `voorstel`, `behandelaar`, `status`, `team`, `afgesloten`

### Uitbetalen

Financiën ziet de betaalopdracht, niet het dossier.

- **Werkstap**: `financien` (verwerking https://example.org/demodam/verwerkingen/schade)
- **Wie**: `actor('team') = 'financien'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen

### Een statusvraag beantwoorden

Het KCC ziet nummer, status en termijn, niet de inhoud.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Schadeclaim** waar `inwoner = actor('contactPersoon')`: `nummer`, `status`, `ingediend`, `reactieVoor`

## Matrix: veld per werkstap

**Schadeclaim**

| Veld | mijn-zaken | schade | beheer | verzekeraar | statuscontact |
|---|---|---|---|---|---|
| `omschrijving` | ja | ja |  | ja |  |
| `bedrag` | ja | ja |  | ja |  |
| `getuigen` | ja | ja |  | ja |  |
| `rekening` | ja | ja |  | ja |  |
| `inwoner` | ja | ja |  | ja |  |
| `voorstel` | ja | ja |  | ja |  |

## Nog open

- `omschrijving` is vrije tekst en kan bijzondere gegevens bevatten. Een schema houdt dat niet tegen; alleen het formulier kan erom vragen het weg te laten.
- Eigen zaak volgen: grondslag nog niet vastgesteld ("AVG art. 15 en BW boek 6, nog te toetsen").
- Eigen zaak volgen: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Schadeclaims behandelen: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e en f, nog te toetsen").
- Schadeclaims behandelen: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Feiten over de plek geven: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- Aansprakelijkheid beoordelen: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder f, nog te toetsen").
- Aansprakelijkheid beoordelen: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Uitbetalen: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
