# Privacyoverzicht: Gehandicaptenparkeerkaart aanvragen

Gegenereerd door `node diensten/privacy.mjs gpk` uit het profiel `nl.vng.gpk` 0.2.0, de doelbindingen 0.1.0 en de blueprint 0.2.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Aanvraag gehandicaptenparkeerkaart | `inwoner` | Identificerend |  | 2 jaar na afgesloten |
| Aanvraag gehandicaptenparkeerkaart | `kenteken` | Identificerend |  | 2 jaar na afgesloten |
| Aanvraag gehandicaptenparkeerkaart | `toelichting` (vrije tekst) | Gezondheid | **art. 9** | 2 jaar na afgesloten |
| Aanvraag gehandicaptenparkeerkaart | `beperking` | Gezondheid | **art. 9** | 2 jaar na afgesloten |
| Keuringsuitslag | `inwoner` | Identificerend |  | 1 jaar na geldigTot |
| Keuringsuitslag | `uitslag` | Gezondheid | **art. 9** | 1 jaar na geldigTot |
| Keuringsuitslag | `geldigTot` | Gezondheid | **art. 9** | 1 jaar na geldigTot |
| Keuringsuitslag | `herkeuring` | Gezondheid | **art. 9** | 1 jaar na geldigTot |
| Gehandicaptenparkeerkaart | `houder` | Identificerend |  | 1 jaar na geldigTot |
| Gehandicaptenparkeerkaart | `kenteken` | Identificerend |  | 1 jaar na geldigTot |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Gehandicaptenparkeerkaart aanvragen | `actor('rol') IN ('inwoner','instelling')` | `soort`, `beperking`, `kenteken`, `afspraak`, `herinnering`, `toelichting` (niets anders) |
| Leges betaald, aanvraag verstuurd | `actor('rol') = 'systeem'` | niets |
| Aanvraag vervalt (niet betaald) | `actor('rol') = 'systeem'` | niets |
| Afspraak keuringsarts verzetten | `(inwoner = actor() OR actor('rol') = 'kcc') AND status IN ('keuring','afspraak-maken')` | `moment`, `locatie` (niets anders) |
| Niet verschenen bij de keuring | `actor('rol') = 'keuringsarts' AND keuringsarts = actor('organisatie') AND status = 'keuring'` | niets |
| Uitslag van de keuring doorgeven | `actor('rol') = 'keuringsarts' AND keuringsarts = actor('organisatie') AND status = 'keuring'` | `uitslag`, `geldigJaren`, `herkeuring` (niets anders) |
| Besluit instellingskaart voorstellen | `actor('rol') = 'medewerker' AND actor('team') = 'gpk' AND status = 'beoordelen'` | `voorstel`, `motivering` |
| Besluit nemen (vier ogen) | `actor('rol') = 'medewerker' AND actor('team') = 'gpk' AND status = 'voorgesteld' AND voorgesteldDoor <> actor()` | `motivering` |
| Kaart afgeven aan de balie | `actor('rol') = 'medewerker' AND actor('team') = 'gpk' AND status = 'afgifte'` | `pasfoto` (niets anders) |
| Laat weten hoe het ging | `inwoner = actor() AND status IN ('kaart-verstrekt','afgewezen')` | `score`, `opmerking` (niets anders) |
| Aanvraag intrekken | `inwoner = actor() AND status IN ('betalen','keuring','afspraak-maken','beoordelen','voorgesteld')` | niets |

## Wie ziet wat, en waarom

### Eigen aanvraag, keuringsuitslag en kaart inzien

De inwoner ziet de eigen aanvraag, de uitslag van de eigen keuring en de eigen kaart.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: BABW art. 49, nog te toetsen; art. 9: Inzage door de betrokkene zelf (AVG art. 15); geen verwerking door derden
- **Aanvraag gehandicaptenparkeerkaart** waar `inwoner = actor()`: alles: `inwoner`, `soort`, `kenteken`, `toelichting` (art. 9), `status`, `ingediend`, `beslisTot`, `keuringsarts`, `keuring`, `hergebruikteKeuring`, `voorgesteldDoor`, `uitkomst`, `beslotenDoor`, `motivering`, `kaart`, `afgesloten`, `team`, `beperking` (art. 9), `afspraak`, `herinnering`, `leges`, `betaald`, `nietVerschenen`, `besloten`, `verstrektDoor`, `feedback`, `voorstel`
- **Keuringsuitslag** waar `inwoner = actor()`: alles: `zaak`, `inwoner`, `uitslag` (art. 9), `geldigTot` (art. 9), `herkeuring` (art. 9), `arts`, `datum`
- **Gehandicaptenparkeerkaart** waar `houder = actor()`: alles: `zaak`, `houder`, `soort`, `nummer`, `kenteken`, `geldigTot`, `status`

### Medisch keuren voor de gehandicaptenparkeerkaart

De keuringsarts ziet wie gekeurd wordt, welke kaart en de toelichting, alleen voor aanvragen die naar die arts zijn gestuurd. Het rapport blijft bij de arts.

- **Werkstap**: `keuring` (verwerking https://example.org/demodam/verwerkingen/gpk-keuring)
- **Wie**: `actor('rol') = 'keuringsarts'`
- **Grondslag**: BABW art. 49, nog te toetsen; art. 9: Nog te bepalen welke uitzondering van art. 9 lid 2 AVG met UAVG geldt
- **Verwerker**: keuringsbureau (verwerkersovereenkomst; subverwerkers nog vast te leggen)
- **Aanvraag gehandicaptenparkeerkaart** waar `keuringsarts = actor('organisatie')`: `inwoner`, `soort`, `beperking` (art. 9), `toelichting` (art. 9), `status`, `afspraak`
- **Keuringsuitslag** waar `arts = actor('organisatie')`: alles: `zaak`, `inwoner`, `uitslag` (art. 9), `geldigTot` (art. 9), `herkeuring` (art. 9), `arts`, `datum`

### Aanvraag behandelen en besluiten

Het team GPK ziet de aanvraag en de uitslag om te besluiten. Geen medisch rapport.

- **Werkstap**: `gpk-behandelen` (verwerking https://example.org/demodam/verwerkingen/gpk)
- **Wie**: `actor('rol') = 'medewerker' AND actor('team') = 'gpk'`
- **Grondslag**: BABW art. 49-51, nog te toetsen; art. 9: Nog te bepalen; alleen de uitslag (afgeleid gezondheidsgegeven) en het vrije veld
- **Aanvraag gehandicaptenparkeerkaart** waar `team = actor('team')`: alles: `inwoner`, `soort`, `kenteken`, `toelichting` (art. 9), `status`, `ingediend`, `beslisTot`, `keuringsarts`, `keuring`, `hergebruikteKeuring`, `voorgesteldDoor`, `uitkomst`, `beslotenDoor`, `motivering`, `kaart`, `afgesloten`, `team`, `beperking` (art. 9), `afspraak`, `herinnering`, `leges`, `betaald`, `nietVerschenen`, `besloten`, `verstrektDoor`, `feedback`, `voorstel`
- **Keuringsuitslag** waar `true`: alles: `zaak`, `inwoner`, `uitslag` (art. 9), `geldigTot` (art. 9), `herkeuring` (art. 9), `arts`, `datum`
- **Gehandicaptenparkeerkaart** waar `true`: alles: `zaak`, `houder`, `soort`, `nummer`, `kenteken`, `geldigTot`, `status`

### Een statusvraag over een GPK-aanvraag beantwoorden

Het KCC beantwoordt een statusvraag en verzet de afspraak met de keuringsarts. Het KCC ziet geen beperking, toelichting of keuringsuitslag.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: Fictief, nog te toetsen
- **Aanvraag gehandicaptenparkeerkaart** waar `inwoner = actor('contactPersoon')`: `soort`, `status`, `ingediend`, `beslisTot`, `afspraak`, `herinnering`, `leges`

### Een gehandicaptenparkeerkaart controleren

De BOA ziet of een kaart geldig is, niet van wie of waarom.

- **Werkstap**: `handhaving` (verwerking https://example.org/demodam/verwerkingen/parkeerhandhaving)
- **Wie**: `actor('rol') = 'boa'`
- **Grondslag**: Wegenverkeerswet, nog te toetsen
- **Gehandicaptenparkeerkaart** waar `true`: `nummer`, `soort`, `kenteken`, `geldigTot`, `status`

## Matrix: veld per werkstap

**Aanvraag gehandicaptenparkeerkaart**

| Veld | mijn-zaken | keuring | gpk-behandelen | statuscontact |
|---|---|---|---|---|
| `inwoner` | ja | ja | ja |  |
| `kenteken` | ja |  | ja |  |
| `toelichting` | ja | ja | ja |  |
| `beperking` | ja | ja | ja |  |

**Keuringsuitslag**

| Veld | mijn-zaken | keuring | gpk-behandelen |
|---|---|---|---|
| `inwoner` | ja | ja | ja |
| `uitslag` | ja | ja | ja |
| `geldigTot` | ja | ja | ja |
| `herkeuring` | ja | ja | ja |

**Gehandicaptenparkeerkaart**

| Veld | mijn-zaken | gpk-behandelen | handhaving |
|---|---|---|---|
| `houder` | ja | ja |  |
| `kenteken` | ja | ja | ja |

## Nog open

- `toelichting` is vrije tekst en kan bijzondere gegevens bevatten. Een schema houdt dat niet tegen; alleen het formulier kan erom vragen het weg te laten.
- Eigen aanvraag, keuringsuitslag en kaart inzien: grondslag nog niet vastgesteld ("BABW art. 49, nog te toetsen").
- Medisch keuren voor de gehandicaptenparkeerkaart: grondslag nog niet vastgesteld ("BABW art. 49, nog te toetsen").
- Medisch keuren voor de gehandicaptenparkeerkaart: art. 9-uitzondering nog niet vastgesteld ("Nog te bepalen welke uitzondering van art. 9 lid 2 AVG met UAVG geldt").
- Aanvraag behandelen en besluiten: grondslag nog niet vastgesteld ("BABW art. 49-51, nog te toetsen").
- Aanvraag behandelen en besluiten: art. 9-uitzondering nog niet vastgesteld ("Nog te bepalen; alleen de uitslag (afgeleid gezondheidsgegeven) en het vrije veld").
- Een statusvraag over een GPK-aanvraag beantwoorden: grondslag nog niet vastgesteld ("Fictief, nog te toetsen").
- Een gehandicaptenparkeerkaart controleren: grondslag nog niet vastgesteld ("Wegenverkeerswet, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
