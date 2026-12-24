# Privacyoverzicht: Grofvuil, afvalpas en milieustraat

Gegenereerd door `node diensten/privacy.mjs afval` uit het profiel `nl.vng.afval` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Afvalpas | `houder` | Identificerend |  | 1 jaar na afgesloten |
| Afvalpas | `adres` | Identificerend |  | 1 jaar na afgesloten |
| Afspraak grofvuil | `inwoner` | Identificerend |  | 1 jaar na afgesloten |
| Afspraak grofvuil | `adres` | Identificerend |  | 1 jaar na afgesloten |
| Bezoek aan de milieustraat | `houder` | Identificerend |  | 2 jaar na op |
| Bezoek aan de milieustraat | `kosten` | Financieel |  | 2 jaar na op |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Afvalpas aanvragen | `actor('rol') = 'inwoner'` | `verloren` (niets anders) |
| Pas blokkeren | `actor('rol') = 'medewerker' AND actor('team') = 'afval' OR houder = actor()` | `reden` (niets anders) |
| Pas vervalt | `actor('rol') = 'systeem'` | niets |
| Grofvuil laten ophalen | `actor('rol') = 'inwoner'` | `datum`, `spullen` (niets anders) |
| Afspraak wijzigen | `inwoner = actor()` | `datum` (niets anders) |
| Afspraak afzeggen | `inwoner = actor()` | niets |
| Ophalen vastleggen | `actor('rol') = 'inzamelaar'` | `opgehaald`, `reden` (niets anders) |
| Melden dat het er nog staat | `inwoner = actor()` | niets |
| Bezoek registreren | `actor('rol') = 'milieustraat'` | `pas`, `soorten` (niets anders) |

## Wie ziet wat, en waarom

### Eigen zaak volgen

De inwoner ziet de eigen zaak.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en Wet milieubeheer, nog te toetsen
- **Afspraak grofvuil** waar `inwoner = actor()`: alles: `nummer`, `inwoner`, `adres`, `datum`, `spullen`, `status`, `reden`, `gemistGemeld`, `team`, `afgesloten`
- **Afvalpas** waar `houder = actor()`: alles: `nummer`, `houder`, `adres`, `uitgegeven`, `vervangt`, `status`, `reden`, `team`, `afgesloten`
- **Bezoek aan de milieustraat** waar `houder = actor()`: alles: `pas`, `houder`, `jaar`, `nummerDitJaar`, `soorten`, `kosten`, `op`

### Afval inzamelen

Het team ziet afspraken, passen en bezoeken.

- **Werkstap**: `afval` (verwerking https://example.org/demodam/verwerkingen/afval)
- **Wie**: `actor('team') = 'afval'`
- **Grondslag**: Wet milieubeheer art. 10.21, nog te toetsen
- **Afspraak grofvuil** waar `true`: alles: `nummer`, `inwoner`, `adres`, `datum`, `spullen`, `status`, `reden`, `gemistGemeld`, `team`, `afgesloten`
- **Afvalpas** waar `true`: alles: `nummer`, `houder`, `adres`, `uitgegeven`, `vervangt`, `status`, `reden`, `team`, `afgesloten`
- **Bezoek aan de milieustraat** waar `true`: alles: `pas`, `houder`, `jaar`, `nummerDitJaar`, `soorten`, `kosten`, `op`

### Grofvuil ophalen

De inzamelaar ziet adres, datum en spullen.

- **Werkstap**: `inzamelen` (verwerking https://example.org/demodam/verwerkingen/afval)
- **Wie**: `actor('rol') = 'inzamelaar'`
- **Grondslag**: Wet milieubeheer art. 10.21, nog te toetsen
- **Afspraak grofvuil** waar `status = 'gepland'`: `nummer`, `adres`, `datum`, `spullen`, `status`, `reden`, `gemistGemeld`

### Een bezoek registreren

De poort leest een pasnummer en ziet geen gegevens.

- **Werkstap**: `milieustraat` (verwerking https://example.org/demodam/verwerkingen/afval)
- **Wie**: `actor('rol') = 'milieustraat'`
- **Grondslag**: Afvalstoffenverordening, nog te toetsen

### Een statusvraag beantwoorden

Het KCC ziet nummer, status en termijn, niet de inhoud.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Afspraak grofvuil** waar `inwoner = actor('contactPersoon')`: alles: `nummer`, `inwoner`, `adres`, `datum`, `spullen`, `status`, `reden`, `gemistGemeld`, `team`, `afgesloten`

## Matrix: veld per werkstap

**Afvalpas**

| Veld | mijn-zaken | afval |
|---|---|---|
| `houder` | ja | ja |
| `adres` | ja | ja |

**Afspraak grofvuil**

| Veld | mijn-zaken | afval | inzamelen | statuscontact |
|---|---|---|---|---|
| `inwoner` | ja | ja |  | ja |
| `adres` | ja | ja | ja | ja |

**Bezoek aan de milieustraat**

| Veld | mijn-zaken | afval |
|---|---|---|
| `houder` | ja | ja |
| `kosten` | ja | ja |

## Nog open

- Eigen zaak volgen: grondslag nog niet vastgesteld ("AVG art. 15 en Wet milieubeheer, nog te toetsen").
- Afval inzamelen: grondslag nog niet vastgesteld ("Wet milieubeheer art. 10.21, nog te toetsen").
- Grofvuil ophalen: grondslag nog niet vastgesteld ("Wet milieubeheer art. 10.21, nog te toetsen").
- Een bezoek registreren: grondslag nog niet vastgesteld ("Afvalstoffenverordening, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
