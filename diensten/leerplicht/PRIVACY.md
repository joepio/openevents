# Privacyoverzicht: Schoolverzuim en verlof

Gegenereerd door `node diensten/privacy.mjs leerplicht` uit het profiel `nl.vng.leerplicht` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Verzuimzaak | `leerling` | Identificerend |  | 3 jaar na afgesloten |
| Verzuimzaak | `leerlingActor` | Identificerend |  | 3 jaar na afgesloten |
| Verzuimzaak | `ouder1` | Identificerend |  | 3 jaar na afgesloten |
| Verzuimzaak | `ouder2` | Identificerend |  | 3 jaar na afgesloten |
| Verzuimzaak | `geboortedatum` | Identificerend |  | 3 jaar na afgesloten |
| Verlof buiten de schoolvakanties | `leerling` | Identificerend |  | 3 jaar na afgesloten |
| Verlof buiten de schoolvakanties | `ouder1` | Identificerend |  | 3 jaar na afgesloten |
| Verlof buiten de schoolvakanties | `ouder2` | Identificerend |  | 3 jaar na afgesloten |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Verzuim melden | `actor('rol') = 'school' OR (actor('rol') = 'medewerker' AND actor('team') = 'leerplicht')` | `leerling`, `soort`, `uren`, `van`, `tot`, `schoolActies`, `toelichting` (niets anders) |
| Zaak oppakken | `actor('rol') = 'medewerker' AND actor('team') = 'leerplicht'` | niets |
| Uitnodigen voor een gesprek | `actor('rol') = 'medewerker' AND actor('team') = 'leerplicht'` | `op`, `plek` (niets anders) |
| Gesprek vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'leerplicht'` | `verschenen`, `met`, `oorzaak`, `afspraken` (niets anders) |
| Doorverwijzen naar hulp | `actor('rol') = 'medewerker' AND actor('team') = 'leerplicht'` | `naar`, `toestemming` (niets anders) |
| Officiële waarschuwing geven | `actor('rol') = 'medewerker' AND actor('team') = 'leerplicht'` | `motivering` (niets anders) |
| Halt of proces-verbaal | `actor('rol') = 'medewerker' AND actor('team') = 'leerplicht'` | `soort`, `tegen`, `motivering` (niets anders) |
| Leerling is weer op school | `actor('rol') = 'school' AND school = actor('school') OR (actor('rol') = 'medewerker' AND actor('team') = 'leerplicht')` | niets |
| Zaak afsluiten | `actor('rol') = 'medewerker' AND actor('team') = 'leerplicht' OR actor('rol') = 'systeem'` | `resultaat` (niets anders) |
| Verlof aanvragen | `actor('rol') = 'inwoner'` | `leerling`, `school`, `van`, `tot`, `reden`, `toelichting` (niets anders) |
| Besluiten over verlof | `(actor('rol') = 'school' AND school = actor('school') AND beslisser = 'school') OR (actor('rol') = 'medewerker' AND actor('team') = 'leerplicht' AND beslisser = 'leerplicht')` | `toekennen`, `motivering` (niets anders) |
| Verlof intrekken | `ouder1 = actor()` | niets |

## Wie ziet wat, en waarom

### Eigen dossier zien

Ouders en leerling zien de zaak over henzelf.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en Leerplichtwet, nog te toetsen
- **Verzuimzaak** waar `ouder1 = actor() OR ouder2 = actor() OR leerlingActor = actor()`: alles: `leerling`, `leerlingActor`, `ouder1`, `ouder2`, `school`, `schoolNaam`, `geboortedatum`, `meldingen`, `uren`, `soort`, `wettelijk`, `gemeld`, `oppakkenVoor`, `behandelaar`, `team`, `status`, `gesprekken`, `uitgenodigd`, `verwijzingen`, `waarschuwing`, `maatregel`, `resultaat`, `afgesloten`
- **Verlof buiten de schoolvakanties** waar `ouder1 = actor() OR ouder2 = actor()`: alles: `leerling`, `ouder1`, `ouder2`, `school`, `van`, `tot`, `schooldagen`, `reden`, `toelichting`, `beslisser`, `aangevraagd`, `beslisTot`, `status`, `motivering`, `team`, `afgesloten`

### Toezicht op de Leerplichtwet

De ambtenaar ziet alle zaken.

- **Werkstap**: `leerplicht` (verwerking https://example.org/demodam/verwerkingen/leerplicht)
- **Wie**: `actor('team') = 'leerplicht'`
- **Grondslag**: Leerplichtwet art. 16 en 22, nog te toetsen
- **Verzuimzaak** waar `true`: alles: `leerling`, `leerlingActor`, `ouder1`, `ouder2`, `school`, `schoolNaam`, `geboortedatum`, `meldingen`, `uren`, `soort`, `wettelijk`, `gemeld`, `oppakkenVoor`, `behandelaar`, `team`, `status`, `gesprekken`, `uitgenodigd`, `verwijzingen`, `waarschuwing`, `maatregel`, `resultaat`, `afgesloten`
- **Verlof buiten de schoolvakanties** waar `true`: alles: `leerling`, `ouder1`, `ouder2`, `school`, `van`, `tot`, `schooldagen`, `reden`, `toelichting`, `beslisser`, `aangevraagd`, `beslisTot`, `status`, `motivering`, `team`, `afgesloten`

### Verzuim melden en volgen

De school ziet de eigen melding en de status, niet de gesprekken of de hulp.

- **Werkstap**: `school-verzuim` (verwerking https://example.org/demodam/verwerkingen/leerplicht)
- **Wie**: `actor('rol') = 'school'`
- **Grondslag**: Leerplichtwet art. 21a, nog te toetsen
- **Verzuimzaak** waar `school = actor('school')`: `leerling`, `school`, `schoolNaam`, `meldingen`, `uren`, `soort`, `wettelijk`, `gemeld`, `behandelaar`, `status`, `resultaat`

### Beslissen over verlof

De directeur ziet aanvragen van de eigen school.

- **Werkstap**: `school-verlof` (verwerking https://example.org/demodam/verwerkingen/leerplicht)
- **Wie**: `actor('rol') = 'school'`
- **Grondslag**: Leerplichtwet art. 13a en 14, nog te toetsen
- **Verlof buiten de schoolvakanties** waar `school = actor('school')`: alles: `leerling`, `ouder1`, `ouder2`, `school`, `van`, `tot`, `schooldagen`, `reden`, `toelichting`, `beslisser`, `aangevraagd`, `beslisTot`, `status`, `motivering`, `team`, `afgesloten`

## Matrix: veld per werkstap

**Verzuimzaak**

| Veld | mijn-zaken | leerplicht | school-verzuim |
|---|---|---|---|
| `leerling` | ja | ja | ja |
| `leerlingActor` | ja | ja |  |
| `ouder1` | ja | ja |  |
| `ouder2` | ja | ja |  |
| `geboortedatum` | ja | ja |  |

**Verlof buiten de schoolvakanties**

| Veld | mijn-zaken | leerplicht | school-verlof |
|---|---|---|---|
| `leerling` | ja | ja | ja |
| `ouder1` | ja | ja | ja |
| `ouder2` | ja | ja | ja |

## Nog open

- Eigen dossier zien: grondslag nog niet vastgesteld ("AVG art. 15 en Leerplichtwet, nog te toetsen").
- Toezicht op de Leerplichtwet: grondslag nog niet vastgesteld ("Leerplichtwet art. 16 en 22, nog te toetsen").
- Verzuim melden en volgen: grondslag nog niet vastgesteld ("Leerplichtwet art. 21a, nog te toetsen").
- Beslissen over verlof: grondslag nog niet vastgesteld ("Leerplichtwet art. 13a en 14, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
