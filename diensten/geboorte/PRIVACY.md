# Privacyoverzicht: Een kind krijgen

Gegenereerd door `node diensten/privacy.mjs geboorte` uit het profiel `nl.vng.geboorte` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Medische verklaring van de geboorte | `moeder` | Identificerend |  | 1 jaar na afgegeven |
| Medische verklaring van de geboorte | `geborenOp` | Identificerend |  | 1 jaar na afgegeven |
| Medische verklaring van de geboorte | `geslacht` | Identificerend |  | 1 jaar na afgegeven |
| Erkenning | `moeder` | Identificerend |  | 20 jaar na afgesloten |
| Erkenning | `erkenner` | Identificerend |  | 20 jaar na afgesloten |
| Aangifte van geboorte | `aangever` | Identificerend |  | 1 jaar na afgesloten |
| Aangifte van geboorte | `moeder` | Identificerend |  | 1 jaar na afgesloten |
| Aangifte van geboorte | `andereOuder` | Identificerend |  | 1 jaar na afgesloten |
| Aangifte van geboorte | `voornamen` | Identificerend |  | 1 jaar na afgesloten |
| Aangifte van geboorte | `achternaam` | Identificerend |  | 1 jaar na afgesloten |
| Aangifte van geboorte | `geslacht` | Identificerend |  | 1 jaar na afgesloten |
| Aangifte van geboorte | `geborenOp` | Identificerend |  | 1 jaar na afgesloten |
| Aangifte van geboorte | `naamAkkoord` | Identificerend |  | 1 jaar na afgesloten |
| Aangifte van geboorte | `akte` | Identificerend |  | 1 jaar na afgesloten |
| Aangifte van geboorte | `kind` | Identificerend |  | 1 jaar na afgesloten |
| Aangifte van geboorte | `afschriftVoor` | Identificerend |  | 1 jaar na afgesloten |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Geboorte verklaren | `actor('rol') = 'geboortezorg'` | `moeder`, `geborenOp`, `geslacht`, `gemeente` (niets anders) |
| Kind erkennen | `actor('rol') = 'inwoner'` | `moeder`, `naam` (niets anders) |
| Toestemming geven voor de erkenning | `moeder = actor()` | `akkoord` (niets anders) |
| Erkenning beoordelen | `actor('rol') = 'medewerker' AND actor('team') = 'burgerzaken'` | `akkoord`, `motivering` (niets anders) |
| Geboorte aangeven | `actor('rol') = 'inwoner'` | `verklaring`, `voornamen`, `naam` (niets anders) |
| Achternaam bevestigen | `moeder = actor() OR andereOuder = actor()` | niets |
| Akte opmaken en kind inschrijven | `actor('rol') = 'medewerker' AND actor('team') = 'burgerzaken'` | `aktenummer` (niets anders) |
| Aangifte weigeren | `actor('rol') = 'medewerker' AND actor('team') = 'burgerzaken'` | `motivering` (niets anders) |
| Afschrift van de akte bestellen | `moeder = actor() OR andereOuder = actor()` | `aantal` (niets anders) |

## Wie ziet wat, en waarom

### Eigen zaak volgen

De inwoner ziet de eigen zaak.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en BW boek 1, nog te toetsen
- **Aangifte van geboorte** waar `moeder = actor() OR andereOuder = actor()`: alles: `nummer`, `aangever`, `moeder`, `andereOuder`, `verklaring`, `voornamen`, `achternaam`, `naamkeuze`, `geslacht`, `geborenOp`, `uiterlijk`, `teLaat`, `naamAkkoord`, `gedaan`, `akte`, `kind`, `afschriften`, `afschriftVoor`, `status`, `motivering`, `team`, `afgesloten`
- **Erkenning** waar `moeder = actor() OR erkenner = actor()`: alles: `moeder`, `erkenner`, `naam`, `gemeld`, `status`, `motivering`, `team`, `afgesloten`
- **Medische verklaring van de geboorte** waar `moeder = actor()`: alles: `moeder`, `geborenOp`, `geslacht`, `gemeente`, `verloskundige`, `afgegeven`, `gebruikt`

### Geboorte inschrijven

Burgerzaken ziet aangifte, erkenning en verklaring.

- **Werkstap**: `geboorte` (verwerking https://example.org/demodam/verwerkingen/geboorte)
- **Wie**: `actor('team') = 'burgerzaken'`
- **Grondslag**: BW art. 1:19 en verder, nog te toetsen
- **Aangifte van geboorte** waar `true`: alles: `nummer`, `aangever`, `moeder`, `andereOuder`, `verklaring`, `voornamen`, `achternaam`, `naamkeuze`, `geslacht`, `geborenOp`, `uiterlijk`, `teLaat`, `naamAkkoord`, `gedaan`, `akte`, `kind`, `afschriften`, `afschriftVoor`, `status`, `motivering`, `team`, `afgesloten`
- **Erkenning** waar `true`: alles: `moeder`, `erkenner`, `naam`, `gemeld`, `status`, `motivering`, `team`, `afgesloten`
- **Medische verklaring van de geboorte** waar `true`: alles: `moeder`, `geborenOp`, `geslacht`, `gemeente`, `verloskundige`, `afgegeven`, `gebruikt`

### Geboorte verklaren

De verloskundige ziet de eigen verklaringen.

- **Werkstap**: `geboortezorg` (verwerking https://example.org/demodam/verwerkingen/geboorte)
- **Wie**: `actor('rol') = 'geboortezorg'`
- **Grondslag**: BW art. 1:19, nog te toetsen
- **Medische verklaring van de geboorte** waar `verloskundige = actor()`: alles: `moeder`, `geborenOp`, `geslacht`, `gemeente`, `verloskundige`, `afgegeven`, `gebruikt`

### Een statusvraag beantwoorden

Het KCC ziet nummer, status en termijn, niet de inhoud.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Aangifte van geboorte** waar `moeder = actor('contactPersoon')`: `nummer`, `status`, `gedaan`, `uiterlijk`

## Matrix: veld per werkstap

**Medische verklaring van de geboorte**

| Veld | mijn-zaken | geboorte | geboortezorg |
|---|---|---|---|
| `moeder` | ja | ja | ja |
| `geborenOp` | ja | ja | ja |
| `geslacht` | ja | ja | ja |

**Erkenning**

| Veld | mijn-zaken | geboorte |
|---|---|---|
| `moeder` | ja | ja |
| `erkenner` | ja | ja |

**Aangifte van geboorte**

| Veld | mijn-zaken | geboorte | statuscontact |
|---|---|---|---|
| `aangever` | ja | ja |  |
| `moeder` | ja | ja |  |
| `andereOuder` | ja | ja |  |
| `voornamen` | ja | ja |  |
| `achternaam` | ja | ja |  |
| `geslacht` | ja | ja |  |
| `geborenOp` | ja | ja |  |
| `naamAkkoord` | ja | ja |  |
| `akte` | ja | ja |  |
| `kind` | ja | ja |  |
| `afschriftVoor` | ja | ja |  |

## Nog open

- Eigen zaak volgen: grondslag nog niet vastgesteld ("AVG art. 15 en BW boek 1, nog te toetsen").
- Geboorte inschrijven: grondslag nog niet vastgesteld ("BW art. 1:19 en verder, nog te toetsen").
- Geboorte verklaren: grondslag nog niet vastgesteld ("BW art. 1:19, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
