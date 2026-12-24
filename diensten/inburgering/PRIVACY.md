# Privacyoverzicht: Inburgeren

Gegenereerd door `node diensten/privacy.mjs inburgering` uit het profiel `nl.vng.inburgering` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Inburgeringstraject | `inburgeraar` | Identificerend |  | 7 jaar na afgesloten |
| Inburgeringstraject | `intake` | Gezondheid | **art. 9** | 7 jaar na afgesloten |
| Inburgeringstraject | `ontzorgdTot` | Financieel |  | 7 jaar na afgesloten |
| Inburgeringstraject | `boetes` | Financieel |  | 7 jaar na afgesloten |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Inburgeringsplichtige aanmelden | `actor('rol') = 'duo' OR (actor('rol') = 'medewerker' AND actor('team') = 'inburgering')` | `inburgeraar`, `doelgroep`, `ingeschreven` (niets anders) |
| Uitnodigen voor een gesprek | `actor('rol') = 'medewerker' AND actor('team') = 'inburgering'` | `op`, `waar`, `tolk` (niets anders) |
| Niet verschenen vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'inburgering'` | `reden`, `verwijtbaar` (niets anders) |
| Leerbaarheidstoets vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'inburgering'` | `advies` (niets anders) |
| Brede intake vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'inburgering'` | `taalniveau`, `opleiding`, `thuis`, `wensen` (niets anders) |
| Plan (PIP) vaststellen | `actor('rol') = 'medewerker' AND actor('team') = 'inburgering'` | `route`, `motivering`, `taalschool`, `urenPerWeek`, `ondersteuning`, `besproken` (niets anders) |
| Van route wisselen | `actor('rol') = 'medewerker' AND actor('team') = 'inburgering'` | `route`, `motivering` (niets anders) |
| Uren vastleggen | `(actor('rol') = 'medewerker' AND actor('team') = 'inburgering') OR (actor('rol') = 'taalschool' AND taalschool = actor('taalschool'))` | `onderdeel`, `uren`, `maand` (niets anders) |
| Examenuitslag vastleggen | `actor('rol') = 'duo'` | `onderdeel`, `niveau` (niets anders) |
| Voortgangsgesprek vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'inburgering'` | `verslag` (niets anders) |
| Waarschuwen | `actor('rol') = 'medewerker' AND actor('team') = 'inburgering'` | `wat`, `herstelVoor` (niets anders) |
| Boete voorstellen | `actor('rol') = 'medewerker' AND actor('team') = 'inburgering'` | `bedrag`, `motivering`, `omstandigheden` (niets anders) |
| Beslissen over de boete | `actor('rol') = 'medewerker' AND actor('team') = 'inburgering'` | `opleggen`, `motivering` (niets anders) |
| Termijn verlengen | `actor('rol') = 'duo'` | `maanden`, `grond` (niets anders) |
| Ontheffing vastleggen | `actor('rol') = 'duo'` | `grond` (niets anders) |
| Overdragen na verhuizing | `actor('rol') = 'medewerker' AND actor('team') = 'inburgering'` | `gemeente` (niets anders) |

## Wie ziet wat, en waarom

### Eigen zaak volgen

De inwoner ziet de eigen zaak.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en Wet inburgering 2021, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Inburgeringstraject** waar `inburgeraar = actor()`: alles: `nummer`, `inburgeraar`, `doelgroep`, `ingeschreven`, `pipVoor`, `behandelaar`, `team`, `leerbaarheid`, `intake` (art. 9), `pip`, `termijnTot`, `uren`, `behaald`, `ontzorgdTot`, `nietVerschenen`, `waarschuwing`, `boetes`, `boetevoorstel`, `taalschool`, `status`, `afgesloten`

### Inburgeraars begeleiden

Het team ziet het hele traject.

- **Werkstap**: `inburgering` (verwerking https://example.org/demodam/verwerkingen/inburgering)
- **Wie**: `actor('team') = 'inburgering'`
- **Grondslag**: Wet inburgering 2021, nog te toetsen; art. 9: AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen
- **Inburgeringstraject** waar `true`: alles: `nummer`, `inburgeraar`, `doelgroep`, `ingeschreven`, `pipVoor`, `behandelaar`, `team`, `leerbaarheid`, `intake` (art. 9), `pip`, `termijnTot`, `uren`, `behaald`, `ontzorgdTot`, `nietVerschenen`, `waarschuwing`, `boetes`, `boetevoorstel`, `taalschool`, `status`, `afgesloten`

### Lessen volgen en uren melden

De taalschool ziet plan en uren, niet de intake.

- **Werkstap**: `taalschool` (verwerking https://example.org/demodam/verwerkingen/inburgering)
- **Wie**: `actor('rol') = 'taalschool'`
- **Grondslag**: Wet inburgering 2021, nog te toetsen
- **Inburgeringstraject** waar `taalschool = actor('taalschool')`: `nummer`, `inburgeraar`, `pip`, `uren`, `behaald`, `termijnTot`, `status`

### Termijnen en examens

DUO ziet plan, uren en termijn.

- **Werkstap**: `duo` (verwerking https://example.org/demodam/verwerkingen/inburgering)
- **Wie**: `actor('rol') = 'duo'`
- **Grondslag**: Wet inburgering 2021, nog te toetsen
- **Inburgeringstraject** waar `true`: `nummer`, `inburgeraar`, `doelgroep`, `ingeschreven`, `pip`, `uren`, `behaald`, `termijnTot`, `status`

### Een statusvraag beantwoorden

Het KCC ziet nummer, status en termijn, niet de inhoud.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Inburgeringstraject** waar `inburgeraar = actor('contactPersoon')`: `nummer`, `status`, `pipVoor`, `behandelaar`

## Matrix: veld per werkstap

**Inburgeringstraject**

| Veld | mijn-zaken | inburgering | taalschool | duo | statuscontact |
|---|---|---|---|---|---|
| `inburgeraar` | ja | ja | ja | ja |  |
| `intake` | ja | ja |  |  |  |
| `ontzorgdTot` | ja | ja |  |  |  |
| `boetes` | ja | ja |  |  |  |

## Nog open

- Eigen zaak volgen: grondslag nog niet vastgesteld ("AVG art. 15 en Wet inburgering 2021, nog te toetsen").
- Eigen zaak volgen: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Inburgeraars begeleiden: grondslag nog niet vastgesteld ("Wet inburgering 2021, nog te toetsen").
- Inburgeraars begeleiden: art. 9-uitzondering nog niet vastgesteld ("AVG art. 9 lid 2, onder g of h, met de sectorwet; nog te bepalen").
- Lessen volgen en uren melden: grondslag nog niet vastgesteld ("Wet inburgering 2021, nog te toetsen").
- Termijnen en examens: grondslag nog niet vastgesteld ("Wet inburgering 2021, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
