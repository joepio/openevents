# Privacyoverzicht: WOZ-waarde en gemeentelijke belastingen

Gegenereerd door `node diensten/privacy.mjs woz` uit het profiel `nl.vng.woz` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Aanslag en WOZ-beschikking | `eigenaar` | Identificerend |  | 7 jaar na dagtekening |
| Aanslag en WOZ-beschikking | `adres` | Identificerend |  | 7 jaar na dagtekening |
| Aanslag en WOZ-beschikking | `waarde` | Financieel |  | 7 jaar na dagtekening |
| Aanslag en WOZ-beschikking | `vorigeWaarde` | Financieel |  | 7 jaar na dagtekening |
| Aanslag en WOZ-beschikking | `bedrag` | Financieel |  | 7 jaar na dagtekening |
| Aanslag en WOZ-beschikking | `heffing` | Financieel |  | 7 jaar na dagtekening |
| Aanslag en WOZ-beschikking | `betaaldBedrag` | Financieel |  | 7 jaar na dagtekening |
| Aanslag en WOZ-beschikking | `openstaand` | Financieel |  | 7 jaar na dagtekening |
| Aanslag en WOZ-beschikking | `onbestreden` | Financieel |  | 7 jaar na dagtekening |
| Bezwaar tegen de WOZ-waarde | `indiener` | Identificerend |  | 7 jaar na afgesloten |
| Bezwaar tegen de WOZ-waarde | `eigenaar` | Identificerend |  | 7 jaar na afgesloten |
| Bezwaar tegen de WOZ-waarde | `gemachtigde` | Identificerend |  | 7 jaar na afgesloten |
| Bezwaar tegen de WOZ-waarde | `eigenWaarde` | Financieel |  | 7 jaar na afgesloten |
| Bezwaar tegen de WOZ-waarde | `voorstel` | Financieel |  | 7 jaar na afgesloten |
| Bezwaar tegen de WOZ-waarde | `taxatie` | Financieel |  | 7 jaar na afgesloten |
| Bezwaar tegen de WOZ-waarde | `uitspraak` | Financieel |  | 7 jaar na afgesloten |
| Betalingsregeling | `inwoner` | Identificerend |  | 7 jaar na afgesloten |
| Betalingsregeling | `bedrag` | Financieel |  | 7 jaar na afgesloten |
| Betalingsregeling | `perTermijn` | Financieel |  | 7 jaar na afgesloten |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Aanslag opleggen | `actor('rol') = 'medewerker' AND actor('team') = 'belastingen' OR actor('rol') = 'systeem'` | `eigenaar`, `adres`, `jaar`, `waarde`, `vorigeWaarde`, `object`, `vergelijking`, `tarief`, `heffing` (niets anders) |
| Betaling verwerken | `actor('rol') = 'systeem'` | `bedrag` (niets anders) |
| Aanmaning | `actor('rol') = 'systeem'` | niets |
| Zelf verlagen, zonder geldig bezwaar | `actor('rol') = 'medewerker' AND actor('team') = 'belastingen'` | `waarde`, `motivering` (niets anders) |
| Bezwaar maken tegen de WOZ-waarde | `actor('rol') IN ('inwoner','organisatie')` | `aanslag`, `gronden`, `eigenWaarde`, `horen` (niets anders) |
| Machtiging aanleveren | `gemachtigde = actor()` | `bijlage` (niets anders) |
| Contact met de eigenaar vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'belastingen'` | `verslag`, `voorstel` (niets anders) |
| Reageren op het voorstel | `eigenaar = actor() OR gemachtigde = actor()` | `akkoord` (niets anders) |
| Nieuwe taxatie vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'taxateurs'` | `waarde`, `toelichting` (niets anders) |
| Hoorgesprek vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'belastingen'` | `verslag` (niets anders) |
| Uitspraak doen op bezwaar | `actor('rol') = 'medewerker' AND actor('team') = 'belastingen'` | `uitkomst`, `waarde`, `motivering`, `kostenvergoeding` (niets anders) |
| Bezwaar intrekken | `eigenaar = actor() OR gemachtigde = actor()` | niets |
| In termijnen betalen | `actor('rol') = 'inwoner'` | `aanslag`, `termijnen` (niets anders) |
| Termijn verwerken | `actor('rol') = 'systeem'` | niets |
| Regeling stoppen | `actor('rol') = 'systeem'` | niets |

## Wie ziet wat, en waarom

### Eigen zaak volgen

De eigenaar ziet aanslag en bezwaar; een gemachtigde alleen het bezwaar.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en Wet WOZ, nog te toetsen
- **Aanslag en WOZ-beschikking** waar `eigenaar = actor()`: alles: `nummer`, `eigenaar`, `adres`, `jaar`, `waarde`, `vorigeWaarde`, `object`, `vergelijking`, `tarief`, `bedrag`, `heffing`, `dagtekening`, `bezwaarTot`, `betaaldBedrag`, `openstaand`, `onbestreden`, `betaling`, `status`, `team`, `afgesloten`
- **Bezwaar tegen de WOZ-waarde** waar `eigenaar = actor() OR gemachtigde = actor()`: alles: `nummer`, `zaak`, `indiener`, `eigenaar`, `gemachtigde`, `machtiging`, `gronden`, `eigenWaarde`, `horen`, `ingediend`, `tijdig`, `beslisTot`, `contact`, `voorstel`, `taxatie`, `gehoord`, `uitspraak`, `behandelaar`, `status`, `team`, `afgesloten`
- **Betalingsregeling** waar `inwoner = actor()`: alles: `zaak`, `inwoner`, `termijnen`, `bedrag`, `perTermijn`, `betaald`, `huidige`, `status`, `afgesloten`

### Belastingen heffen en bezwaar behandelen

Het team ziet aanslag, bezwaar en regeling.

- **Werkstap**: `belastingen` (verwerking https://example.org/demodam/verwerkingen/woz)
- **Wie**: `actor('team') = 'belastingen'`
- **Grondslag**: Wet WOZ en Gemeentewet, nog te toetsen
- **Aanslag en WOZ-beschikking** waar `true`: alles: `nummer`, `eigenaar`, `adres`, `jaar`, `waarde`, `vorigeWaarde`, `object`, `vergelijking`, `tarief`, `bedrag`, `heffing`, `dagtekening`, `bezwaarTot`, `betaaldBedrag`, `openstaand`, `onbestreden`, `betaling`, `status`, `team`, `afgesloten`
- **Bezwaar tegen de WOZ-waarde** waar `true`: alles: `nummer`, `zaak`, `indiener`, `eigenaar`, `gemachtigde`, `machtiging`, `gronden`, `eigenWaarde`, `horen`, `ingediend`, `tijdig`, `beslisTot`, `contact`, `voorstel`, `taxatie`, `gehoord`, `uitspraak`, `behandelaar`, `status`, `team`, `afgesloten`
- **Betalingsregeling** waar `true`: alles: `zaak`, `inwoner`, `termijnen`, `bedrag`, `perTermijn`, `betaald`, `huidige`, `status`, `afgesloten`

### Waarde opnieuw bepalen

De taxateur ziet object, gronden en waarden, niet de naam of de betaling.

- **Werkstap**: `taxeren` (verwerking https://example.org/demodam/verwerkingen/woz)
- **Wie**: `actor('team') = 'taxateurs'`
- **Grondslag**: Wet WOZ art. 17, nog te toetsen
- **Aanslag en WOZ-beschikking** waar `true`: `nummer`, `adres`, `jaar`, `waarde`, `vorigeWaarde`, `object`, `vergelijking`
- **Bezwaar tegen de WOZ-waarde** waar `true`: `nummer`, `zaak`, `gronden`, `eigenWaarde`, `taxatie`, `status`, `beslisTot`

### Een statusvraag beantwoorden

Het KCC ziet nummer, status en termijn, niet de inhoud.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Aanslag en WOZ-beschikking** waar `eigenaar = actor('contactPersoon')`: `nummer`, `jaar`, `dagtekening`, `bezwaarTot`, `status`

## Matrix: veld per werkstap

**Aanslag en WOZ-beschikking**

| Veld | mijn-zaken | belastingen | taxeren | statuscontact |
|---|---|---|---|---|
| `eigenaar` | ja | ja |  |  |
| `adres` | ja | ja | ja |  |
| `waarde` | ja | ja | ja |  |
| `vorigeWaarde` | ja | ja | ja |  |
| `bedrag` | ja | ja |  |  |
| `heffing` | ja | ja |  |  |
| `betaaldBedrag` | ja | ja |  |  |
| `openstaand` | ja | ja |  |  |
| `onbestreden` | ja | ja |  |  |

**Bezwaar tegen de WOZ-waarde**

| Veld | mijn-zaken | belastingen | taxeren |
|---|---|---|---|
| `indiener` | ja | ja |  |
| `eigenaar` | ja | ja |  |
| `gemachtigde` | ja | ja |  |
| `eigenWaarde` | ja | ja | ja |
| `voorstel` | ja | ja |  |
| `taxatie` | ja | ja | ja |
| `uitspraak` | ja | ja |  |

**Betalingsregeling**

| Veld | mijn-zaken | belastingen |
|---|---|---|
| `inwoner` | ja | ja |
| `bedrag` | ja | ja |
| `perTermijn` | ja | ja |

## Nog open

- Eigen zaak volgen: grondslag nog niet vastgesteld ("AVG art. 15 en Wet WOZ, nog te toetsen").
- Belastingen heffen en bezwaar behandelen: grondslag nog niet vastgesteld ("Wet WOZ en Gemeentewet, nog te toetsen").
- Waarde opnieuw bepalen: grondslag nog niet vastgesteld ("Wet WOZ art. 17, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
