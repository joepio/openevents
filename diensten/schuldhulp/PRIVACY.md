# Privacyoverzicht: Hulp bij schulden

Gegenereerd door `node diensten/privacy.mjs schuldhulp` uit het profiel `nl.vng.schuldhulp` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Schuldhulptraject | `inwoner` | Identificerend |  | 5 jaar na afgesloten |
| Schuldhulptraject | `partner` | Identificerend |  | 5 jaar na afgesloten |
| Schuldhulptraject | `afloscapaciteit` | Financieel |  | 5 jaar na afgesloten |
| Schuldhulptraject | `vermogen` | Financieel |  | 5 jaar na afgesloten |
| Schuldhulptraject | `beschikbaar` | Financieel |  | 5 jaar na afgesloten |
| Schuld in een traject | `inwoner` | Identificerend |  | **geen termijn** |
| Schuld in een traject | `partner` | Identificerend |  | **geen termijn** |
| Schuld in een traject | `bedrag` | Financieel |  | **geen termijn** |
| Schuld in een traject | `saldo` | Financieel |  | **geen termijn** |
| Schuld in een traject | `voorstel` | Financieel |  | **geen termijn** |
| Schuld in een traject | `uitgekeerd` | Financieel |  | **geen termijn** |
| Schuld in een traject | `kwijtgescholden` | Financieel |  | **geen termijn** |
| Budgetplan | `inwoner` | Identificerend |  | **geen termijn** |
| Budgetplan | `partner` | Identificerend |  | **geen termijn** |
| Budgetplan | `inkomsten` | Financieel |  | **geen termijn** |
| Budgetplan | `uitgaven` | Financieel |  | **geen termijn** |
| Budgetplan | `inkomen` | Financieel |  | **geen termijn** |
| Budgetplan | `lasten` | Financieel |  | **geen termijn** |
| Budgetplan | `saldo` | Financieel |  | **geen termijn** |
| Budgetplan | `vtlb` | Financieel |  | **geen termijn** |
| Budgetplan | `afloscapaciteit` | Financieel |  | **geen termijn** |
| Budgetplan | `vermogen` | Financieel |  | **geen termijn** |
| Gesprek in een traject | `inwoner` | Identificerend |  | **geen termijn** |
| Gesprek in een traject | `partner` | Identificerend |  | **geen termijn** |
| Beschikking schuldhulpverlening | `inwoner` | Identificerend |  | **geen termijn** |
| Beschikking schuldhulpverlening | `partner` | Identificerend |  | **geen termijn** |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Hulp bij schulden vragen | `actor('rol') IN ('inwoner','kcc','ketenpartner','systeem') OR (actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp')` | `namens`, `partner`, `wijze`, `bedreigend`, `organisatie` (niets anders) |
| Eerste gesprek vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp'` | `hulpvraag`, `burgerlijkeStaat`, `gemeenschapVanGoederen`, `wijze`, `afspraken`, `wilHulp` (niets anders) |
| Budgetplan vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp'` | `inkomsten`, `uitgaven`, `vtlb`, `vtlbVersie`, `vermogen` (niets anders) |
| Schuld toevoegen | `actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp'` | `traject`, `schuldeiser`, `contact`, `gemachtigde`, `bedrag`, `preferent`, `convenant`, `ontstaanBij`, `ontstaan` (niets anders) |
| Besluit over toelating | `actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp'` | `besluit`, `motivering`, `doelen`, `verplichtingen`, `begeleiding` (niets anders) |
| Gesprek vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp'` | `soort`, `wijze`, `verschenen`, `afspraken` (niets anders) |
| Schuldregeling starten | `actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp'` | `product`, `looptijd` (niets anders) |
| Saldo opgeven | `contact = actor() OR (actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp')` | `saldo`, `geschat` (niets anders) |
| Voorstel aan alle schuldeisers | `actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp'` | `toelichting` (niets anders) |
| Reageren op het voorstel | `contact = actor() OR (actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp')` | `akkoord`, `reden` (niets anders) |
| Dwangakkoord vragen aan de rechtbank | `actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp'` | `zitting` (niets anders) |
| Uitspraak rechtbank vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp'` | `toegewezen`, `motivering` (niets anders) |
| Uitdelen aan schuldeisers | `actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp'` | `bedrag` (niets anders) |
| Waarschuwen: afspraken niet nagekomen | `actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp'` | `wat`, `termijnDagen` (niets anders) |
| Traject beëindigen | `actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp'` | `reden`, `motivering` (niets anders) |
| Traject afronden | `actor('rol') = 'medewerker' AND actor('team') = 'schuldhulp'` | `resultaat` (niets anders) |

## Wie ziet wat, en waarom

### Eigen traject volgen

De inwoner en de partner die meedoet zien het hele dossier.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en Wgs art. 4a, nog te toetsen
- **Schuldhulptraject** waar `inwoner = actor() OR partner = actor()`: alles: `inwoner`, `partner`, `burgerlijkeStaat`, `gemeenschapVanGoederen`, `aanmelding`, `bedreigend`, `aangemeld`, `eersteGesprekVoor`, `hulpvraag`, `hulpvraagVastgesteld`, `beslisTot`, `status`, `behandelaar`, `team`, `budgetplan`, `afloscapaciteit`, `vermogen`, `product`, `looptijd`, `beschikbaar`, `percentage`, `percentagePreferent`, `ronde`, `regelingVoor`, `zitting`, `aflossenTot`, `waarschuwing`, `afgesloten`, `resultaat`
- **Schuld in een traject** waar `inwoner = actor() OR partner = actor()`: alles: `traject`, `inwoner`, `partner`, `schuldeiser`, `contact`, `gemachtigde`, `ontstaanBij`, `ontstaan`, `preferent`, `convenant`, `bedrag`, `saldo`, `status`, `geschat`, `voorstel`, `reden`, `uitgekeerd`, `kwijtgescholden`
- **Budgetplan** waar `inwoner = actor() OR partner = actor()`: alles: `traject`, `inwoner`, `partner`, `versie`, `per`, `inkomsten`, `uitgaven`, `inkomen`, `lasten`, `saldo`, `vtlb`, `vtlbVersie`, `afloscapaciteit`, `vermogen`, `opgesteldDoor`
- **Gesprek in een traject** waar `inwoner = actor() OR partner = actor()`: alles: `traject`, `inwoner`, `partner`, `soort`, `wijze`, `verschenen`, `afspraken`, `door`, `op`
- **Beschikking schuldhulpverlening** waar `inwoner = actor() OR partner = actor()`: alles: `zaak`, `inwoner`, `partner`, `soort`, `motivering`, `planVanAanpak`, `grondslag`, `datum`, `rechtsmiddel`

### Schuldhulp verlenen

Het team ziet het hele traject.

- **Werkstap**: `schuldhulp` (verwerking https://example.org/demodam/verwerkingen/schuldhulp)
- **Wie**: `actor('team') = 'schuldhulp'`
- **Grondslag**: Wgs art. 3 en 8, nog te toetsen
- **Schuldhulptraject** waar `true`: alles: `inwoner`, `partner`, `burgerlijkeStaat`, `gemeenschapVanGoederen`, `aanmelding`, `bedreigend`, `aangemeld`, `eersteGesprekVoor`, `hulpvraag`, `hulpvraagVastgesteld`, `beslisTot`, `status`, `behandelaar`, `team`, `budgetplan`, `afloscapaciteit`, `vermogen`, `product`, `looptijd`, `beschikbaar`, `percentage`, `percentagePreferent`, `ronde`, `regelingVoor`, `zitting`, `aflossenTot`, `waarschuwing`, `afgesloten`, `resultaat`
- **Schuld in een traject** waar `true`: alles: `traject`, `inwoner`, `partner`, `schuldeiser`, `contact`, `gemachtigde`, `ontstaanBij`, `ontstaan`, `preferent`, `convenant`, `bedrag`, `saldo`, `status`, `geschat`, `voorstel`, `reden`, `uitgekeerd`, `kwijtgescholden`
- **Budgetplan** waar `true`: alles: `traject`, `inwoner`, `partner`, `versie`, `per`, `inkomsten`, `uitgaven`, `inkomen`, `lasten`, `saldo`, `vtlb`, `vtlbVersie`, `afloscapaciteit`, `vermogen`, `opgesteldDoor`
- **Gesprek in een traject** waar `true`: alles: `traject`, `inwoner`, `partner`, `soort`, `wijze`, `verschenen`, `afspraken`, `door`, `op`
- **Beschikking schuldhulpverlening** waar `true`: alles: `zaak`, `inwoner`, `partner`, `soort`, `motivering`, `planVanAanpak`, `grondslag`, `datum`, `rechtsmiddel`

### Saldo opgeven en op een voorstel reageren

Een schuldeiser ziet alleen de eigen vordering en het voorstel daarop.

- **Werkstap**: `schuldeiser` (verwerking https://example.org/demodam/verwerkingen/schuldhulp)
- **Wie**: `contact = actor()`
- **Grondslag**: Wgs, toestemming en NVVK-gedragscode, nog te toetsen
- **Schuld in een traject** waar `contact = actor()`: `traject`, `schuldeiser`, `bedrag`, `saldo`, `status`, `voorstel`, `reden`, `uitgekeerd`, `kwijtgescholden`

### Een statusvraag beantwoorden

Het KCC ziet voortgang en termijn, geen schulden.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Schuldhulptraject** waar `inwoner = actor('contactPersoon')`: `status`, `aangemeld`, `eersteGesprekVoor`, `beslisTot`, `behandelaar`

## Matrix: veld per werkstap

**Schuldhulptraject**

| Veld | mijn-zaken | schuldhulp | statuscontact |
|---|---|---|---|
| `inwoner` | ja | ja |  |
| `partner` | ja | ja |  |
| `afloscapaciteit` | ja | ja |  |
| `vermogen` | ja | ja |  |
| `beschikbaar` | ja | ja |  |

**Schuld in een traject**

| Veld | mijn-zaken | schuldhulp | schuldeiser |
|---|---|---|---|
| `inwoner` | ja | ja |  |
| `partner` | ja | ja |  |
| `bedrag` | ja | ja | ja |
| `saldo` | ja | ja | ja |
| `voorstel` | ja | ja | ja |
| `uitgekeerd` | ja | ja | ja |
| `kwijtgescholden` | ja | ja | ja |

**Budgetplan**

| Veld | mijn-zaken | schuldhulp |
|---|---|---|
| `inwoner` | ja | ja |
| `partner` | ja | ja |
| `inkomsten` | ja | ja |
| `uitgaven` | ja | ja |
| `inkomen` | ja | ja |
| `lasten` | ja | ja |
| `saldo` | ja | ja |
| `vtlb` | ja | ja |
| `afloscapaciteit` | ja | ja |
| `vermogen` | ja | ja |

**Gesprek in een traject**

| Veld | mijn-zaken | schuldhulp |
|---|---|---|
| `inwoner` | ja | ja |
| `partner` | ja | ja |

**Beschikking schuldhulpverlening**

| Veld | mijn-zaken | schuldhulp |
|---|---|---|
| `inwoner` | ja | ja |
| `partner` | ja | ja |

## Nog open

- Schuld in een traject: geen bewaartermijn.
- Budgetplan: geen bewaartermijn.
- Gesprek in een traject: geen bewaartermijn.
- Beschikking schuldhulpverlening: geen bewaartermijn.
- Eigen traject volgen: grondslag nog niet vastgesteld ("AVG art. 15 en Wgs art. 4a, nog te toetsen").
- Schuldhulp verlenen: grondslag nog niet vastgesteld ("Wgs art. 3 en 8, nog te toetsen").
- Saldo opgeven en op een voorstel reageren: grondslag nog niet vastgesteld ("Wgs, toestemming en NVVK-gedragscode, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
