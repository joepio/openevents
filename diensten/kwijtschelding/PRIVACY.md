# Privacyoverzicht: Kwijtschelding gemeentelijke belastingen aanvragen

Gegenereerd door `node diensten/privacy.mjs kwijtschelding` uit het profiel `nl.vng.kwijtschelding` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Verzoek om kwijtschelding | `inwoner` | Identificerend |  | 7 jaar na ingediend |
| Verzoek om kwijtschelding | `bedrag` | Financieel |  | 7 jaar na ingediend |
| Verzoek om kwijtschelding | `huishouden` | Financieel |  | 7 jaar na ingediend |
| Besluit op kwijtschelding | `voor` | Identificerend |  | 7 jaar na datum |
| Besluit op kwijtschelding | `kwijtgescholden` | Financieel |  | 7 jaar na datum |
| Besluit op kwijtschelding | `teBetalen` | Financieel |  | 7 jaar na datum |
| Besluit op kwijtschelding | `berekening` | Financieel |  | 7 jaar na datum |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Kwijtschelding aanvragen | `actor('rol') IN ('inwoner', 'kcc')` | `aanslag`, `dagtekening`, `bedrag`, `toestemmingToets`, `huishouden`, `namens` |
| Uitkomst geautomatiseerde toets | `actor('rol') = 'inlichtingenbureau' AND status = 'toets'` | `uitkomst` |
| Om aanvulling vragen | `actor('rol') = 'medewerker' AND actor('team') = 'belastingen'` | `wat` |
| Gegevens aanvullen | `inwoner = actor()` | `huishouden`, `toelichting` |
| Besluiten | `actor('rol') = 'medewerker' AND actor('team') = 'belastingen'` | `afwijzen`, `motivering` |
| Verzoek intrekken | `inwoner = actor()` | niets |
| Buiten behandeling stellen | `actor('rol') = 'systeem' OR (actor('rol') = 'medewerker' AND actor('team') = 'belastingen')` | `reden` |

## Wie ziet wat, en waarom

### Eigen verzoek om kwijtschelding volgen

De inwoner ziet het eigen verzoek, de opgegeven gegevens en het besluit.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: Invorderingswet 1990 art. 26, nog te toetsen
- **Verzoek om kwijtschelding** waar `inwoner = actor()`: alles: `inwoner`, `aanslag`, `dagtekening`, `bedrag`, `status`, `ingediend`, `beslisTot`, `toestemmingToets`, `toets`, `huishouden`, `aanvulling`, `herstelTot`, `behandelaar`, `invorderingOpgeschort`, `besluit`, `team`
- **Besluit op kwijtschelding** waar `voor = actor()`: alles: `zaak`, `voor`, `uitkomst`, `kwijtgescholden`, `teBetalen`, `berekening`, `motivering`, `grondslag`, `datum`, `rechtsmiddel`

### Een statusvraag over kwijtschelding beantwoorden

Het KCC ziet de voortgang en wat er nog nodig is, niet het inkomen, het vermogen of de berekening.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: Fictief, nog te toetsen
- **Verzoek om kwijtschelding** waar `inwoner = actor('contactPersoon')`: `aanslag`, `status`, `ingediend`, `beslisTot`, `aanvulling`, `herstelTot`
- **Besluit op kwijtschelding** waar `voor = actor('contactPersoon')`: `zaak`, `uitkomst`, `datum`, `rechtsmiddel`

### Verzoek om kwijtschelding beoordelen en besluiten

Het team belastingen ziet het hele verzoek om te kunnen rekenen en besluiten.

- **Werkstap**: `kwijtschelding-beoordelen` (verwerking https://example.org/demodam/verwerkingen/kwijtschelding)
- **Wie**: `actor('rol') = 'medewerker' AND actor('team') = 'belastingen'`
- **Grondslag**: Invorderingswet 1990 art. 26 en Uitvoeringsregeling, nog te toetsen
- **Verzoek om kwijtschelding** waar `team = actor('team')`: alles: `inwoner`, `aanslag`, `dagtekening`, `bedrag`, `status`, `ingediend`, `beslisTot`, `toestemmingToets`, `toets`, `huishouden`, `aanvulling`, `herstelTot`, `behandelaar`, `invorderingOpgeschort`, `besluit`, `team`
- **Besluit op kwijtschelding** waar `true`: alles: `zaak`, `voor`, `uitkomst`, `kwijtgescholden`, `teBetalen`, `berekening`, `motivering`, `grondslag`, `datum`, `rechtsmiddel`

### Invordering stilzetten en hervatten

Het team invordering weet dat er een verzoek loopt en wat er na het besluit nog te betalen is, zonder de financiële gegevens van het huishouden.

- **Werkstap**: `invordering` (verwerking https://example.org/demodam/verwerkingen/invordering)
- **Wie**: `actor('team') = 'invordering'`
- **Grondslag**: Fictief, nog te toetsen
- **Verzoek om kwijtschelding** waar `true`: `inwoner`, `aanslag`, `bedrag`, `status`, `invorderingOpgeschort`
- **Besluit op kwijtschelding** waar `true`: `zaak`, `voor`, `uitkomst`, `kwijtgescholden`, `teBetalen`, `datum`

### Geautomatiseerde kwijtscheldingstoets uitvoeren

Het Inlichtingenbureau krijgt alleen wie het is en om welke aanslag het gaat, en alleen zolang de toets openstaat.

- **Werkstap**: `toets` (verwerking https://example.org/demodam/verwerkingen/kwijtscheldingstoets)
- **Wie**: `actor('rol') = 'inlichtingenbureau'`
- **Grondslag**: Toestemming van de inwoner in het verzoek, nog te toetsen
- **Verzoek om kwijtschelding** waar `status = 'toets'`: `inwoner`, `aanslag`, `status`

## Matrix: veld per werkstap

**Verzoek om kwijtschelding**

| Veld | mijn-zaken | statuscontact | kwijtschelding-beoordelen | invordering | toets |
|---|---|---|---|---|---|
| `inwoner` | ja |  | ja | ja | ja |
| `bedrag` | ja |  | ja | ja |  |
| `huishouden` | ja |  | ja |  |  |

**Besluit op kwijtschelding**

| Veld | mijn-zaken | statuscontact | kwijtschelding-beoordelen | invordering |
|---|---|---|---|---|
| `voor` | ja |  | ja | ja |
| `kwijtgescholden` | ja |  | ja | ja |
| `teBetalen` | ja |  | ja | ja |
| `berekening` | ja |  | ja |  |

## Nog open

- Eigen verzoek om kwijtschelding volgen: grondslag nog niet vastgesteld ("Invorderingswet 1990 art. 26, nog te toetsen").
- Een statusvraag over kwijtschelding beantwoorden: grondslag nog niet vastgesteld ("Fictief, nog te toetsen").
- Verzoek om kwijtschelding beoordelen en besluiten: grondslag nog niet vastgesteld ("Invorderingswet 1990 art. 26 en Uitvoeringsregeling, nog te toetsen").
- Invordering stilzetten en hervatten: grondslag nog niet vastgesteld ("Fictief, nog te toetsen").
- Geautomatiseerde kwijtscheldingstoets uitvoeren: grondslag nog niet vastgesteld ("Toestemming van de inwoner in het verzoek, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
