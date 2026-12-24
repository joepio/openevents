# Privacyoverzicht: Vroegsignalering van schulden

Gegenereerd door `node diensten/privacy.mjs vroegsignalering` uit het profiel `nl.vng.vroegsignalering` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Signaal van een betalingsachterstand | `inwoner` | Identificerend |  | 2 jaar na ontvangen |
| Signaal van een betalingsachterstand | `bedrag` | Financieel |  | 2 jaar na ontvangen |
| Vroegsignalering: contact met een inwoner | `inwoner` | Identificerend |  | 2 jaar na afgesloten |
| Vroegsignalering: contact met een inwoner | `totaal` | Financieel |  | 2 jaar na afgesloten |
| Contactpoging | `inwoner` | Identificerend |  | 2 jaar na op |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Betalingsachterstand melden | `actor('rol') = 'signaalpartner'` | `inwoner`, `soort`, `bedrag`, `maanden`, `dreiging`, `inspanningen` (niets anders) |
| Contactpoging vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'vroegsignalering'` | `wijze`, `resultaat`, `uitkomst`, `notitie` (niets anders) |
| Ja, ik wil hulp | `inwoner = actor()` | niets |
| Nee, ik wil geen hulp | `inwoner = actor()` | niets |
| Signaal is onterecht | `actor('rol') = 'medewerker' AND actor('team') = 'vroegsignalering'` | `reden` (niets anders) |
| Afsluiten zonder contact | `actor('rol') = 'systeem'` | `resultaat` (niets anders) |

## Wie ziet wat, en waarom

### Achterstand melden en terugkoppeling krijgen

De partner ziet alleen het eigen signaal en de afgesproken terugkoppeling.

- **Werkstap**: `signaal-melden` (verwerking https://example.org/demodam/verwerkingen/vroegsignalering)
- **Wie**: `actor('rol') = 'signaalpartner'`
- **Grondslag**: Wgs art. 3 lid 1 onder b, nog te toetsen
- **Signaal van een betalingsachterstand** waar `partner = actor()`: alles: `inwoner`, `partner`, `partnerNaam`, `soort`, `bedrag`, `maanden`, `dreiging`, `inspanningen`, `ontvangen`, `melding`, `terugkoppeling`

### Hulp aanbieden bij achterstanden

Het team ziet signalen, melding en contactpogingen.

- **Werkstap**: `vroegsignalering` (verwerking https://example.org/demodam/verwerkingen/vroegsignalering)
- **Wie**: `actor('team') = 'vroegsignalering'`
- **Grondslag**: Wgs art. 3 en 8, nog te toetsen
- **Signaal van een betalingsachterstand** waar `true`: alles: `inwoner`, `partner`, `partnerNaam`, `soort`, `bedrag`, `maanden`, `dreiging`, `inspanningen`, `ontvangen`, `melding`, `terugkoppeling`
- **Vroegsignalering: contact met een inwoner** waar `true`: alles: `inwoner`, `signalen`, `soorten`, `totaal`, `maanden`, `bedreigend`, `recidive`, `jongere`, `route`, `routeReden`, `status`, `resultaat`, `bereikt`, `pogingen`, `ontvangen`, `contactVoor`, `einde`, `traject`, `team`, `afgesloten`
- **Contactpoging** waar `true`: alles: `melding`, `inwoner`, `wijze`, `resultaat`, `notitie`, `door`, `op`

### Eigen melding zien en kiezen

De inwoner ziet wat er gemeld is en kiest of hulp welkom is.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en Wgs, nog te toetsen
- **Signaal van een betalingsachterstand** waar `inwoner = actor()`: alles: `inwoner`, `partner`, `partnerNaam`, `soort`, `bedrag`, `maanden`, `dreiging`, `inspanningen`, `ontvangen`, `melding`, `terugkoppeling`
- **Vroegsignalering: contact met een inwoner** waar `inwoner = actor()`: alles: `inwoner`, `signalen`, `soorten`, `totaal`, `maanden`, `bedreigend`, `recidive`, `jongere`, `route`, `routeReden`, `status`, `resultaat`, `bereikt`, `pogingen`, `ontvangen`, `contactVoor`, `einde`, `traject`, `team`, `afgesloten`

## Matrix: veld per werkstap

**Signaal van een betalingsachterstand**

| Veld | signaal-melden | vroegsignalering | mijn-zaken |
|---|---|---|---|
| `inwoner` | ja | ja | ja |
| `bedrag` | ja | ja | ja |

**Vroegsignalering: contact met een inwoner**

| Veld | vroegsignalering | mijn-zaken |
|---|---|---|
| `inwoner` | ja | ja |
| `totaal` | ja | ja |

**Contactpoging**

| Veld | vroegsignalering |
|---|---|
| `inwoner` | ja |

## Nog open

- Achterstand melden en terugkoppeling krijgen: grondslag nog niet vastgesteld ("Wgs art. 3 lid 1 onder b, nog te toetsen").
- Hulp aanbieden bij achterstanden: grondslag nog niet vastgesteld ("Wgs art. 3 en 8, nog te toetsen").
- Eigen melding zien en kiezen: grondslag nog niet vastgesteld ("AVG art. 15 en Wgs, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
