# Privacyoverzicht: Een horecazaak beginnen

Gegenereerd door `node diensten/privacy.mjs horeca` uit het profiel `nl.vng.horeca` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Horecavergunning | `ondernemer` | Identificerend |  | 5 jaar na afgesloten |
| Horecavergunning | `leidinggevenden` | Identificerend |  | 5 jaar na afgesloten |
| Horecavergunning | `wijziging` | Identificerend |  | 5 jaar na afgesloten |
| Ontheffing voor een feest of evenement | `aanvrager` | Identificerend |  | 2 jaar na afgesloten |
| Ontheffing voor een feest of evenement | `leidinggevende` | Identificerend |  | 2 jaar na afgesloten |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Horecavergunning aanvragen | `actor('rol') IN ('inwoner','organisatie')` | `zaaknaam`, `kvk`, `adres`, `soort`, `oppervlakte`, `terras`, `leidinggevenden` (niets anders) |
| Leges betaald | `actor('rol') = 'systeem'` | niets |
| Toetsen verwerken | `actor('rol') = 'systeem'` | `toetsen` (niets anders) |
| Beslissen over de vergunning | `actor('rol') = 'medewerker' AND actor('team') = 'burgemeester'` | `verlenen`, `weigeringsgrond`, `zienswijze`, `voorschriften`, `motivering` (niets anders) |
| Opening melden | `ondernemer = actor()` | `op` (niets anders) |
| Leidinggevende toevoegen of verwijderen | `ondernemer = actor()` | `toevoegen`, `verwijderen` (niets anders) |
| Beslissen over leidinggevenden | `actor('rol') = 'medewerker' AND actor('team') = 'vergunningen'` | `akkoord`, `motivering` (niets anders) |
| Vergunning schorsen | `actor('rol') = 'medewerker' AND actor('team') = 'burgemeester'` | `weken`, `motivering` (niets anders) |
| Schorsing beëindigen | `actor('rol') = 'systeem'` | niets |
| Vergunning intrekken | `actor('rol') = 'medewerker' AND actor('team') = 'burgemeester' OR ondernemer = actor()` | `motivering` (niets anders) |
| Vergunning vervallen | `actor('rol') = 'systeem'` | `reden` (niets anders) |
| Ontheffing voor alcohol op een feest aanvragen | `actor('rol') IN ('inwoner','organisatie')` | `evenement`, `plek`, `van`, `tot`, `leidinggevende` (niets anders) |
| Beslissen over de ontheffing | `actor('rol') = 'medewerker' AND actor('team') = 'vergunningen'` | `verlenen`, `motivering` (niets anders) |

## Wie ziet wat, en waarom

### Eigen vergunning regelen

De ondernemer ziet de eigen vergunning.

- **Werkstap**: `ondernemen` (verwerking https://example.org/demodam/verwerkingen/horeca)
- **Wie**: `actor('rol') = 'organisatie'`
- **Grondslag**: Alcoholwet art. 3, nog te toetsen
- **Horecavergunning** waar `ondernemer = actor()`: alles: `nummer`, `ondernemer`, `zaaknaam`, `kvk`, `adres`, `soort`, `oppervlakte`, `terras`, `leidinggevenden`, `wijziging`, `geweigerdeWijzigingen`, `aangevraagd`, `beslisTot`, `leges`, `toetsen`, `voorschriften`, `besluit`, `verleendOp`, `inGebruik`, `schorsing`, `status`, `team`, `afgesloten`
- **Ontheffing voor een feest of evenement** waar `aanvrager = actor()`: alles: `nummer`, `aanvrager`, `evenement`, `plek`, `van`, `tot`, `leidinggevende`, `besluit`, `status`, `team`, `afgesloten`

### Vergunningen behandelen

Het team ziet aanvragen, wijzigingen en ontheffingen.

- **Werkstap**: `vergunningen` (verwerking https://example.org/demodam/verwerkingen/horeca)
- **Wie**: `actor('team') = 'vergunningen'`
- **Grondslag**: Alcoholwet art. 26 en 27, nog te toetsen
- **Horecavergunning** waar `true`: alles: `nummer`, `ondernemer`, `zaaknaam`, `kvk`, `adres`, `soort`, `oppervlakte`, `terras`, `leidinggevenden`, `wijziging`, `geweigerdeWijzigingen`, `aangevraagd`, `beslisTot`, `leges`, `toetsen`, `voorschriften`, `besluit`, `verleendOp`, `inGebruik`, `schorsing`, `status`, `team`, `afgesloten`
- **Ontheffing voor een feest of evenement** waar `true`: alles: `nummer`, `aanvrager`, `evenement`, `plek`, `van`, `tot`, `leidinggevende`, `besluit`, `status`, `team`, `afgesloten`

### Besluiten over horeca

De burgemeester ziet het dossier.

- **Werkstap**: `burgemeester` (verwerking https://example.org/demodam/verwerkingen/horeca)
- **Wie**: `actor('team') = 'burgemeester'`
- **Grondslag**: Alcoholwet art. 3, 31 en 32, nog te toetsen
- **Horecavergunning** waar `true`: alles: `nummer`, `ondernemer`, `zaaknaam`, `kvk`, `adres`, `soort`, `oppervlakte`, `terras`, `leidinggevenden`, `wijziging`, `geweigerdeWijzigingen`, `aangevraagd`, `beslisTot`, `leges`, `toetsen`, `voorschriften`, `besluit`, `verleendOp`, `inGebruik`, `schorsing`, `status`, `team`, `afgesloten`

### Adviseren over openbare orde

De politie ziet de aanvraag en de leidinggevenden.

- **Werkstap**: `politie` (verwerking https://example.org/demodam/verwerkingen/horeca)
- **Wie**: `actor('team') = 'politie'`
- **Grondslag**: Alcoholwet art. 8 en 27, nog te toetsen
- **Horecavergunning** waar `true`: alles: `nummer`, `ondernemer`, `zaaknaam`, `kvk`, `adres`, `soort`, `oppervlakte`, `terras`, `leidinggevenden`, `wijziging`, `geweigerdeWijzigingen`, `aangevraagd`, `beslisTot`, `leges`, `toetsen`, `voorschriften`, `besluit`, `verleendOp`, `inGebruik`, `schorsing`, `status`, `team`, `afgesloten`
- **Ontheffing voor een feest of evenement** waar `true`: alles: `nummer`, `aanvrager`, `evenement`, `plek`, `van`, `tot`, `leidinggevende`, `besluit`, `status`, `team`, `afgesloten`

### Toetsen op Bibob

Het Bibob-team ziet de eigen toets.

- **Werkstap**: `bibob` (verwerking https://example.org/demodam/verwerkingen/horeca)
- **Wie**: `actor('team') = 'bibob'`
- **Grondslag**: Wet Bibob, nog te toetsen

### Toezicht op horeca

De toezichthouder ziet wat op de vergunning staat, niet de toetsen.

- **Werkstap**: `horeca-toezicht` (verwerking https://example.org/demodam/verwerkingen/horeca)
- **Wie**: `actor('team') = 'handhaving'`
- **Grondslag**: Alcoholwet art. 41, nog te toetsen
- **Horecavergunning** waar `true`: `nummer`, `zaaknaam`, `kvk`, `adres`, `soort`, `terras`, `leidinggevenden`, `voorschriften`, `status`, `schorsing`, `verleendOp`
- **Ontheffing voor een feest of evenement** waar `true`: alles: `nummer`, `aanvrager`, `evenement`, `plek`, `van`, `tot`, `leidinggevende`, `besluit`, `status`, `team`, `afgesloten`

### Een statusvraag beantwoorden

Het KCC ziet nummer, status en termijn, niet de inhoud.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Horecavergunning** waar `ondernemer = actor('contactPersoon')`: `nummer`, `zaaknaam`, `adres`, `status`, `beslisTot`

## Matrix: veld per werkstap

**Horecavergunning**

| Veld | ondernemen | vergunningen | burgemeester | politie | horeca-toezicht | statuscontact |
|---|---|---|---|---|---|---|
| `ondernemer` | ja | ja | ja | ja |  |  |
| `leidinggevenden` | ja | ja | ja | ja | ja |  |
| `wijziging` | ja | ja | ja | ja |  |  |

**Ontheffing voor een feest of evenement**

| Veld | ondernemen | vergunningen | politie | horeca-toezicht |
|---|---|---|---|---|
| `aanvrager` | ja | ja | ja | ja |
| `leidinggevende` | ja | ja | ja | ja |

## Nog open

- Eigen vergunning regelen: grondslag nog niet vastgesteld ("Alcoholwet art. 3, nog te toetsen").
- Vergunningen behandelen: grondslag nog niet vastgesteld ("Alcoholwet art. 26 en 27, nog te toetsen").
- Besluiten over horeca: grondslag nog niet vastgesteld ("Alcoholwet art. 3, 31 en 32, nog te toetsen").
- Adviseren over openbare orde: grondslag nog niet vastgesteld ("Alcoholwet art. 8 en 27, nog te toetsen").
- Toetsen op Bibob: grondslag nog niet vastgesteld ("Wet Bibob, nog te toetsen").
- Toezicht op horeca: grondslag nog niet vastgesteld ("Alcoholwet art. 41, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
