# Privacyoverzicht: Inkomenstoeslag en bijzondere bijstand

Gegenereerd door `node diensten/privacy.mjs minima` uit het profiel `nl.vng.minima` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Aanvraag minimaregeling | `aanvrager` | Identificerend |  | 7 jaar na afgesloten |
| Aanvraag minimaregeling | `inkomen` | Financieel |  | 7 jaar na afgesloten |
| Aanvraag minimaregeling | `vermogen` | Financieel |  | 7 jaar na afgesloten |
| Aanvraag minimaregeling | `maandenLaagInkomen` | Financieel |  | 7 jaar na afgesloten |
| Aanvraag minimaregeling | `kosten` | Financieel |  | 7 jaar na afgesloten |
| Aanvraag minimaregeling | `rekening` | Financieel |  | 7 jaar na afgesloten |
| Aanvraag minimaregeling | `berekening` | Financieel |  | 7 jaar na afgesloten |
| Aanvraag minimaregeling | `voorstel` | Financieel |  | 7 jaar na afgesloten |
| Aanvraag minimaregeling | `besluit` | Financieel |  | 7 jaar na afgesloten |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Toeslag of bijzondere bijstand aanvragen | `actor('rol') = 'inwoner'` | `regeling`, `leefvorm`, `inkomen`, `vermogen`, `maandenLaagInkomen`, `uitzicht`, `kosten`, `rekening` (niets anders) |
| Toeslag geven zonder aanvraag | `(actor('rol') = 'medewerker' AND actor('team') = 'inkomen') OR actor('rol') = 'systeem'` | `uitkering` (niets anders) |
| Bewijs opvragen | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `wat` (niets anders) |
| Aanvullen | `aanvrager = actor()` | `inkomen`, `vermogen`, `bijlagen` (niets anders) |
| Besluit voorstellen | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `toekennen`, `vorm`, `motivering`, `afwijkendBedrag` (niets anders) |
| Besluit vaststellen | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `akkoord`, `reden` (niets anders) |
| Aanvraag intrekken | `aanvrager = actor()` | niets |

## Wie ziet wat, en waarom

### Eigen zaak volgen

De inwoner ziet de eigen zaak.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en Participatiewet, nog te toetsen
- **Aanvraag minimaregeling** waar `aanvrager = actor()`: alles: `nummer`, `aanvrager`, `regeling`, `leefvorm`, `inkomen`, `vermogen`, `maandenLaagInkomen`, `uitzicht`, `kosten`, `rekening`, `ambtshalve`, `ingediend`, `beslisTot`, `gevraagd`, `berekening`, `voorstel`, `besluit`, `peildatum`, `status`, `team`, `afgesloten`

### Recht op een minimaregeling beoordelen

Het team ziet de aanvraag en de berekening.

- **Werkstap**: `minima` (verwerking https://example.org/demodam/verwerkingen/minima)
- **Wie**: `actor('team') = 'inkomen'`
- **Grondslag**: Participatiewet art. 35 en 36, nog te toetsen
- **Aanvraag minimaregeling** waar `true`: alles: `nummer`, `aanvrager`, `regeling`, `leefvorm`, `inkomen`, `vermogen`, `maandenLaagInkomen`, `uitzicht`, `kosten`, `rekening`, `ambtshalve`, `ingediend`, `beslisTot`, `gevraagd`, `berekening`, `voorstel`, `besluit`, `peildatum`, `status`, `team`, `afgesloten`

### Uitbetalen

Financiën ziet de betaalopdracht, niet het dossier.

- **Werkstap**: `financien` (verwerking https://example.org/demodam/verwerkingen/minima)
- **Wie**: `actor('team') = 'financien'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen

### Een statusvraag beantwoorden

Het KCC ziet nummer, status en termijn, niet de inhoud.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Aanvraag minimaregeling** waar `aanvrager = actor('contactPersoon')`: `nummer`, `status`, `ingediend`, `beslisTot`

## Matrix: veld per werkstap

**Aanvraag minimaregeling**

| Veld | mijn-zaken | minima | statuscontact |
|---|---|---|---|
| `aanvrager` | ja | ja |  |
| `inkomen` | ja | ja |  |
| `vermogen` | ja | ja |  |
| `maandenLaagInkomen` | ja | ja |  |
| `kosten` | ja | ja |  |
| `rekening` | ja | ja |  |
| `berekening` | ja | ja |  |
| `voorstel` | ja | ja |  |
| `besluit` | ja | ja |  |

## Nog open

- Eigen zaak volgen: grondslag nog niet vastgesteld ("AVG art. 15 en Participatiewet, nog te toetsen").
- Recht op een minimaregeling beoordelen: grondslag nog niet vastgesteld ("Participatiewet art. 35 en 36, nog te toetsen").
- Uitbetalen: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
