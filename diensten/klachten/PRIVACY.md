# Privacyoverzicht: Klacht over de gemeente

Gegenereerd door `node diensten/privacy.mjs klachten` uit het profiel `nl.vng.klachten` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Klacht over gedrag van de gemeente | `klager` | Identificerend |  | 5 jaar na afgesloten |
| Klacht over gedrag van de gemeente | `beklaagde` | Identificerend |  | 5 jaar na afgesloten |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Klacht indienen | `actor('rol') IN ('inwoner','organisatie','kcc') OR (actor('rol') = 'medewerker' AND actor('team') = 'klachten')` | `soort`, `over`, `omschrijving`, `gebeurdOp`, `wens`, `namens`, `kanaal` (niets anders) |
| Behandelaar aanwijzen | `actor('rol') = 'medewerker' AND actor('team') = 'klachten'` | `behandelaar`, `beklaagde` (niets anders) |
| Niet in behandeling nemen | `actor('rol') = 'medewerker' AND actor('team') = 'klachten'` | `grond`, `motivering` (niets anders) |
| Doorsturen: dit is geen klacht | `actor('rol') = 'medewerker' AND actor('team') = 'klachten'` | `naar`, `toelichting` (niets anders) |
| Oplossing voorstellen na een gesprek | `behandelaar = actor()` | `voorstel` (niets anders) |
| Reageren op de oplossing | `klager = actor()` | `tevreden` (niets anders) |
| Reageren als betrokken medewerker | `beklaagde = actor()` | `reactie` (niets anders) |
| Gesprek plannen | `behandelaar = actor()` | `op`, `plek` (niets anders) |
| Verslag van het gesprek vastleggen | `behandelaar = actor()` | `afgezien`, `verslag` (niets anders) |
| Termijn met vier weken verlengen | `behandelaar = actor()` | `motivering` (niets anders) |
| Klacht afhandelen | `behandelaar = actor()` | `oordeel`, `bevindingen`, `conclusie`, `maatregel`, `maatregelVoor` (niets anders) |
| Verbetering afronden | `actor('rol') = 'medewerker' AND (over = actor('team') OR actor('team') = 'klachten')` | `resultaat` (niets anders) |
| Klacht intrekken | `klager = actor()` | niets |

## Wie ziet wat, en waarom

### Eigen klacht volgen

De klager ziet de hele klacht.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: Awb titel 9.1, nog te toetsen
- **Klacht over gedrag van de gemeente** waar `klager = actor()`: alles: `klager`, `kanaal`, `nummer`, `soort`, `over`, `beklaagde`, `omschrijving`, `gebeurdOp`, `wens`, `ontvangen`, `beslisTot`, `verdaagd`, `uitstelAkkoord`, `behandelaar`, `team`, `status`, `voorstel`, `reactie`, `hoorzitting`, `uitkomst`, `maatregel`, `doorgestuurd`, `afgesloten`

### Klachten coördineren

De coördinator ziet alle klachten.

- **Werkstap**: `klachten` (verwerking https://example.org/demodam/verwerkingen/klachten)
- **Wie**: `actor('team') = 'klachten'`
- **Grondslag**: Awb titel 9.1, nog te toetsen
- **Klacht over gedrag van de gemeente** waar `true`: alles: `klager`, `kanaal`, `nummer`, `soort`, `over`, `beklaagde`, `omschrijving`, `gebeurdOp`, `wens`, `ontvangen`, `beslisTot`, `verdaagd`, `uitstelAkkoord`, `behandelaar`, `team`, `status`, `voorstel`, `reactie`, `hoorzitting`, `uitkomst`, `maatregel`, `doorgestuurd`, `afgesloten`

### Een klacht onderzoeken

De behandelaar ziet de toegewezen klacht.

- **Werkstap**: `klacht-behandelen` (verwerking https://example.org/demodam/verwerkingen/klachten)
- **Wie**: `behandelaar = actor()`
- **Grondslag**: Awb art. 9:7, nog te toetsen
- **Klacht over gedrag van de gemeente** waar `behandelaar = actor()`: alles: `klager`, `kanaal`, `nummer`, `soort`, `over`, `beklaagde`, `omschrijving`, `gebeurdOp`, `wens`, `ontvangen`, `beslisTot`, `verdaagd`, `uitstelAkkoord`, `behandelaar`, `team`, `status`, `voorstel`, `reactie`, `hoorzitting`, `uitkomst`, `maatregel`, `doorgestuurd`, `afgesloten`

### Reageren op een klacht

De betrokken medewerker ziet de klacht, zonder het account van de klager.

- **Werkstap**: `betrokken-medewerker` (verwerking https://example.org/demodam/verwerkingen/klachten)
- **Wie**: `beklaagde = actor() AND klager <> actor()`
- **Grondslag**: Awb art. 9:9 en 9:10, nog te toetsen
- **Klacht over gedrag van de gemeente** waar `beklaagde = actor()`: `nummer`, `soort`, `omschrijving`, `gebeurdOp`, `wens`, `ontvangen`, `status`, `reactie`, `hoorzitting`, `uitkomst`, `behandelaar`

### Een statusvraag beantwoorden

Het KCC ziet alleen voortgang.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Klacht over gedrag van de gemeente** waar `klager = actor('contactPersoon')`: `nummer`, `status`, `ontvangen`, `beslisTot`, `behandelaar`

## Matrix: veld per werkstap

**Klacht over gedrag van de gemeente**

| Veld | mijn-zaken | klachten | klacht-behandelen | betrokken-medewerker | statuscontact |
|---|---|---|---|---|---|
| `klager` | ja | ja | ja |  |  |
| `beklaagde` | ja | ja | ja |  |  |

## Nog open

- Eigen klacht volgen: grondslag nog niet vastgesteld ("Awb titel 9.1, nog te toetsen").
- Klachten coördineren: grondslag nog niet vastgesteld ("Awb titel 9.1, nog te toetsen").
- Een klacht onderzoeken: grondslag nog niet vastgesteld ("Awb art. 9:7, nog te toetsen").
- Reageren op een klacht: grondslag nog niet vastgesteld ("Awb art. 9:9 en 9:10, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
