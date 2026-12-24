# Privacyoverzicht: Evenement organiseren

Gegenereerd door `node diensten/privacy.mjs evenementen` uit het profiel `nl.vng.evenementen` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Evenement | `organisator` | Identificerend |  | 5 jaar na afgesloten |
| Besluit over een evenement | `voor` | Identificerend |  | **geen termijn** |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Evenement op de kalender zetten | `actor('rol') IN ('inwoner', 'organisatie')` | `naam`, `soort`, `locatie`, `begin`, `eind`, `bezoekers`, `gemeente` (niets anders) |
| Evenement aanvragen of melden | `actor('rol') IN ('inwoner', 'organisatie')` | `naam`, `soort`, `locatie`, `begin`, `eind`, `bezoekers`, `gemeente`, `kenmerken`, `documenten` (niets anders) |
| Aanvraag aanvullen | `organisator = actor()` | `documenten`, `kenmerken` (niets anders) |
| Aanvraag controleren en indelen | `actor('rol') = 'medewerker' AND actor('team') = 'evenementen'` | `categorie`, `motivering` (niets anders) |
| Buiten behandeling laten | `actor('rol') = 'medewerker' AND actor('team') = 'evenementen'` | `reden` (niets anders) |
| Klein evenement verbieden | `actor('rol') = 'medewerker' AND actor('team') IN ('evenementen', 'burgemeester')` | `weigeringsgrond`, `motivering` (niets anders) |
| Advies geven | `actor('rol') IN ('ketenpartner','medewerker') AND team = actor('team') AND status = 'gevraagd'` | `oordeel`, `voorwaarden`, `toelichting`, `vertrouwelijk` (niets anders) |
| Beslistermijn verlengen | `actor('rol') = 'medewerker' AND actor('team') = 'evenementen'` | `weken`, `motivering` (niets anders) |
| Besluiten over de vergunning | `actor('rol') = 'medewerker' AND actor('team') IN ('evenementen', 'burgemeester')` | `uitkomst`, `voorwaarden`, `motivering`, `weigeringsgrond` (niets anders) |
| Schouw vastleggen | `actor('team') IN ('evenementen','toezicht','brandweer')` | `akkoord`, `punten` (niets anders) |
| Evenement afgelasten | `organisator = actor() OR (actor('rol') = 'medewerker' AND actor('team') IN ('evenementen', 'burgemeester'))` | `reden` (niets anders) |
| Aanvraag intrekken | `organisator = actor()` | niets |
| Evaluatie vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'evenementen'` | `bezoekers`, `incidenten`, `verslag`, `aandachtspunten` (niets anders) |
| Melding akkoord (niets gehoord) | `actor('rol') = 'systeem'` | niets |
| Adviestermijn verstreken | `actor('rol') = 'systeem'` | niets |
| Evenement is geweest | `actor('rol') = 'systeem'` | niets |

## Wie ziet wat, en waarom

### Eigen evenement regelen

De organisator ziet de aanvraag en het besluit, niet de adviezen.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') IN ('inwoner', 'organisatie')`
- **Grondslag**: Gemeentewet art. 174 en de APV, nog te toetsen
- **Evenement** waar `organisator = actor()`: alles: `organisator`, `organisatorNaam`, `kvk`, `gemeente`, `naam`, `soort`, `locatie`, `begin`, `eind`, `bezoekers`, `kenmerken`, `documenten`, `procedure`, `status`, `risico`, `categorie`, `ontbreekt`, `teLaat`, `botstMet`, `ingediend`, `beslisTot`, `verdaagd`, `herstelTot`, `behandelaar`, `team`, `besluit`, `nummer`, `schouw`, `evaluatie`, `afgesloten`
- **Besluit over een evenement** waar `true`: alles: `zaak`, `voor`, `uitkomst`, `voorwaarden`, `motivering`, `weigeringsgrond`, `door`, `namens`, `datum`, `rechtsmiddel`

### Evenementen behandelen

De behandelaar ziet aanvraag en adviezen, niet de vertrouwelijke toelichting.

- **Werkstap**: `evenementen` (verwerking https://example.org/demodam/verwerkingen/evenementen)
- **Wie**: `actor('team') = 'evenementen'`
- **Grondslag**: Gemeentewet art. 174, nog te toetsen
- **Evenement** waar `true`: alles: `organisator`, `organisatorNaam`, `kvk`, `gemeente`, `naam`, `soort`, `locatie`, `begin`, `eind`, `bezoekers`, `kenmerken`, `documenten`, `procedure`, `status`, `risico`, `categorie`, `ontbreekt`, `teLaat`, `botstMet`, `ingediend`, `beslisTot`, `verdaagd`, `herstelTot`, `behandelaar`, `team`, `besluit`, `nummer`, `schouw`, `evaluatie`, `afgesloten`
- **Advies van een partner** waar `true`: alles: `zaak`, `partner`, `team`, `gevraagd`, `deadline`, `status`, `oordeel`, `voorwaarden`, `toelichting`, `door`, `uitgebracht`
- **Besluit over een evenement** waar `true`: alles: `zaak`, `voor`, `uitkomst`, `voorwaarden`, `motivering`, `weigeringsgrond`, `door`, `namens`, `datum`, `rechtsmiddel`

### Adviseren over veiligheid

Diensten zien de aanvraag zonder contactgegevens, en elkaars advies.

- **Werkstap**: `advies-geven` (verwerking https://example.org/demodam/verwerkingen/evenementen)
- **Wie**: `actor('team') IN ('politie', 'brandweer', 'ghor', 'verkeer', 'toezicht')`
- **Grondslag**: Wet veiligheidsregio's en Politiewet 2012, nog te toetsen
- **Evenement** waar `true`: `nummer`, `naam`, `soort`, `gemeente`, `locatie`, `begin`, `eind`, `bezoekers`, `kenmerken`, `documenten`, `status`, `risico`, `categorie`, `botstMet`, `organisatorNaam`, `team`, `besluit`, `schouw`, `evaluatie`
- **Advies van een partner** waar `true`: alles: `zaak`, `partner`, `team`, `gevraagd`, `deadline`, `status`, `oordeel`, `voorwaarden`, `toelichting`, `door`, `uitgebracht`
- **Vertrouwelijke toelichting bij een advies** waar `team = actor('team')`: alles: `zaak`, `advies`, `team`, `tekst`, `door`, `op`

### Besluiten over een evenement

De burgemeester ziet ook de vertrouwelijke toelichting.

- **Werkstap**: `burgemeester` (verwerking https://example.org/demodam/verwerkingen/evenementen)
- **Wie**: `actor('team') = 'burgemeester'`
- **Grondslag**: Gemeentewet art. 174, nog te toetsen
- **Evenement** waar `true`: alles: `organisator`, `organisatorNaam`, `kvk`, `gemeente`, `naam`, `soort`, `locatie`, `begin`, `eind`, `bezoekers`, `kenmerken`, `documenten`, `procedure`, `status`, `risico`, `categorie`, `ontbreekt`, `teLaat`, `botstMet`, `ingediend`, `beslisTot`, `verdaagd`, `herstelTot`, `behandelaar`, `team`, `besluit`, `nummer`, `schouw`, `evaluatie`, `afgesloten`
- **Advies van een partner** waar `true`: alles: `zaak`, `partner`, `team`, `gevraagd`, `deadline`, `status`, `oordeel`, `voorwaarden`, `toelichting`, `door`, `uitgebracht`
- **Vertrouwelijke toelichting bij een advies** waar `true`: alles: `zaak`, `advies`, `team`, `tekst`, `door`, `op`
- **Besluit over een evenement** waar `true`: alles: `zaak`, `voor`, `uitkomst`, `voorwaarden`, `motivering`, `weigeringsgrond`, `door`, `namens`, `datum`, `rechtsmiddel`

## Matrix: veld per werkstap

**Evenement**

| Veld | mijn-zaken | evenementen | advies-geven | burgemeester |
|---|---|---|---|---|
| `organisator` | ja | ja |  | ja |

**Besluit over een evenement**

| Veld | mijn-zaken | evenementen | burgemeester |
|---|---|---|---|
| `voor` | ja | ja | ja |

## Nog open

- Advies van een partner: geen bewaartermijn.
- Vertrouwelijke toelichting bij een advies: geen bewaartermijn.
- Besluit over een evenement: geen bewaartermijn.
- Eigen evenement regelen: grondslag nog niet vastgesteld ("Gemeentewet art. 174 en de APV, nog te toetsen").
- Evenementen behandelen: grondslag nog niet vastgesteld ("Gemeentewet art. 174, nog te toetsen").
- Adviseren over veiligheid: grondslag nog niet vastgesteld ("Wet veiligheidsregio's en Politiewet 2012, nog te toetsen").
- Besluiten over een evenement: grondslag nog niet vastgesteld ("Gemeentewet art. 174, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
