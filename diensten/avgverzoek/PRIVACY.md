# Privacyoverzicht: Privacyverzoeken

Gegenereerd door `node diensten/privacy.mjs avgverzoek` uit het profiel `nl.vng.avgverzoek` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| AVG-verzoek | `inwoner` | Identificerend |  | 2 jaar na afgesloten |
| Gegevens van een afdeling | `inwoner` | Identificerend |  | 1 jaar na afgesloten |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| AVG-verzoek doen | `actor('rol') IN ('inwoner','kcc')` | `recht`, `omschrijving`, `onderwerpen`, `namens` (niets anders) |
| Identiteit vaststellen | `actor('rol') = 'medewerker' AND actor('team') = 'privacy' OR actor('rol') = 'kcc'` | `wijze` (niets anders) |
| Uitzetten bij afdelingen | `actor('rol') = 'medewerker' AND actor('team') = 'privacy'` | `teams`, `vraag` (niets anders) |
| Gegevens opleveren | `actor('rol') = 'medewerker' AND voorTeam = actor('team')` | `gevonden`, `systemen`, `gegevens`, `overAnderen`, `ontvangers`, `uitgevoerd`, `bewaarplicht` (niets anders) |
| Termijn met twee maanden verlengen | `actor('rol') = 'medewerker' AND actor('team') = 'privacy'` | `motivering` (niets anders) |
| Beslissen op het verzoek | `actor('rol') = 'medewerker' AND actor('team') = 'privacy'` | `uitkomst`, `grond`, `motivering`, `antwoord`, `anderenAfgeschermd` (niets anders) |
| Andere organisaties inlichten | `actor('rol') = 'medewerker' AND actor('team') = 'privacy'` | `wie` (niets anders) |
| Verzoek intrekken | `inwoner = actor()` | niets |

## Wie ziet wat, en waarom

### Eigen zaak volgen

De inwoner ziet verzoek en antwoord, niet de deelvragen.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en AVG art. 12, nog te toetsen
- **AVG-verzoek** waar `inwoner = actor()`: alles: `nummer`, `inwoner`, `recht`, `omschrijving`, `onderwerpen`, `identiteit`, `ontvangen`, `beslisTot`, `verlengd`, `besluit`, `antwoord`, `behandelaar`, `status`, `team`, `afgesloten`

### Privacyverzoeken afhandelen

De privacymedewerker ziet alles bij het verzoek.

- **Werkstap**: `privacy` (verwerking https://example.org/demodam/verwerkingen/avgverzoek)
- **Wie**: `actor('team') = 'privacy'`
- **Grondslag**: AVG art. 12 en 15 tot en met 22, nog te toetsen
- **AVG-verzoek** waar `true`: alles: `nummer`, `inwoner`, `recht`, `omschrijving`, `onderwerpen`, `identiteit`, `ontvangen`, `beslisTot`, `verlengd`, `besluit`, `antwoord`, `behandelaar`, `status`, `team`, `afgesloten`
- **Gegevens van een afdeling** waar `true`: alles: `zaak`, `inwoner`, `recht`, `vraag`, `voorTeam`, `deadline`, `status`, `gevonden`, `systemen`, `gegevens`, `overAnderen`, `ontvangers`, `uitgevoerd`, `bewaarplicht`, `door`, `afgesloten`

### Gegevens van de eigen afdeling geven

Een afdeling ziet alleen de eigen deelvraag.

- **Werkstap**: `deel-leveren` (verwerking https://example.org/demodam/verwerkingen/avgverzoek)
- **Wie**: `actor('rol') = 'medewerker'`
- **Grondslag**: AVG art. 12, nog te toetsen
- **Gegevens van een afdeling** waar `voorTeam = actor('team')`: alles: `zaak`, `inwoner`, `recht`, `vraag`, `voorTeam`, `deadline`, `status`, `gevonden`, `systemen`, `gegevens`, `overAnderen`, `ontvangers`, `uitgevoerd`, `bewaarplicht`, `door`, `afgesloten`

### Een statusvraag beantwoorden

Het KCC ziet nummer, status en termijn, niet de inhoud.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **AVG-verzoek** waar `inwoner = actor('contactPersoon')`: `nummer`, `status`, `ontvangen`, `beslisTot`, `identiteit`

## Matrix: veld per werkstap

**AVG-verzoek**

| Veld | mijn-zaken | privacy | statuscontact |
|---|---|---|---|
| `inwoner` | ja | ja |  |

**Gegevens van een afdeling**

| Veld | privacy | deel-leveren |
|---|---|---|
| `inwoner` | ja | ja |

## Nog open

- Eigen zaak volgen: grondslag nog niet vastgesteld ("AVG art. 15 en AVG art. 12, nog te toetsen").
- Privacyverzoeken afhandelen: grondslag nog niet vastgesteld ("AVG art. 12 en 15 tot en met 22, nog te toetsen").
- Gegevens van de eigen afdeling geven: grondslag nog niet vastgesteld ("AVG art. 12, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
