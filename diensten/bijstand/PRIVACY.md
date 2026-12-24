# Privacyoverzicht: Bijstandsuitkering aanvragen en ontvangen

Gegenereerd door `node diensten/privacy.mjs bijstand` uit het profiel `nl.vng.bijstand` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Aanvraag bijstandsuitkering | `inwoner` | Identificerend |  | 10 jaar na afgesloten |
| Aanvraag bijstandsuitkering | `partner` | Identificerend |  | 10 jaar na afgesloten |
| Aanvraag bijstandsuitkering | `inkomen` | Financieel |  | 10 jaar na afgesloten |
| Aanvraag bijstandsuitkering | `vermogen` | Financieel |  | 10 jaar na afgesloten |
| Aanvraag bijstandsuitkering | `rekening` | Financieel |  | 10 jaar na afgesloten |
| Aanvraag bijstandsuitkering | `voorstel` | Financieel |  | 10 jaar na afgesloten |
| Aanvraag bijstandsuitkering | `opdrachten` | Financieel |  | 10 jaar na afgesloten |
| Bijstandsuitkering | `inwoner` | Identificerend |  | 10 jaar na afgesloten |
| Bijstandsuitkering | `partner` | Identificerend |  | 10 jaar na afgesloten |
| Bijstandsuitkering | `inkomen` | Financieel |  | 10 jaar na afgesloten |
| Bijstandsuitkering | `rekening` | Financieel |  | 10 jaar na afgesloten |
| Bijstandsuitkering | `nieuweRekening` | Financieel |  | 10 jaar na afgesloten |
| Bijstandsuitkering | `opdrachten` | Financieel |  | 10 jaar na afgesloten |
| Maandspecificatie | `inwoner` | Identificerend |  | **geen termijn** |
| Maandspecificatie | `partner` | Identificerend |  | **geen termijn** |
| Maandspecificatie | `norm` | Financieel |  | **geen termijn** |
| Maandspecificatie | `inkomen` | Financieel |  | **geen termijn** |
| Maandspecificatie | `vrijgelaten` | Financieel |  | **geen termijn** |
| Maandspecificatie | `maatregel` | Financieel |  | **geen termijn** |
| Maandspecificatie | `recht` | Financieel |  | **geen termijn** |
| Maandspecificatie | `reservering` | Financieel |  | **geen termijn** |
| Maandspecificatie | `inhouding` | Financieel |  | **geen termijn** |
| Maandspecificatie | `uitbetaald` | Financieel |  | **geen termijn** |
| Besluit bijstand | `inwoner` | Identificerend |  | **geen termijn** |
| Besluit bijstand | `partner` | Identificerend |  | **geen termijn** |
| Besluit bijstand | `bedrag` | Financieel |  | **geen termijn** |
| Vordering op een uitkering | `inwoner` | Identificerend |  | **geen termijn** |
| Vordering op een uitkering | `partner` | Identificerend |  | **geen termijn** |
| Vordering op een uitkering | `bedrag` | Financieel |  | **geen termijn** |
| Vordering op een uitkering | `open` | Financieel |  | **geen termijn** |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Melden voor bijstand | `actor('rol') = 'inwoner' OR actor('rol') = 'kcc'` | `namens` (niets anders) |
| Zoektermijn van vier weken overslaan | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `motivering` (niets anders) |
| Zoektermijn voorbij | `actor('rol') = 'systeem'` | niets |
| Bijstand aanvragen | `inwoner = actor()` | `leefvorm`, `partner`, `huisgenoten`, `inkomen`, `wisselendeInkomsten`, `vermogen`, `rekening`, `gewensteIngang`, `redenEerder` (niets anders) |
| Meetekenen als partner | `partner = actor()` | niets |
| Gegevens opvragen | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `wat`, `dagen` (niets anders) |
| Gegevens aanleveren | `inwoner = actor()` | `bijlagen` (niets anders) |
| Buiten behandeling laten | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `motivering` (niets anders) |
| Voorschot verstrekken | `actor('rol') = 'systeem' OR (actor('rol') = 'medewerker' AND actor('team') = 'inkomen')` | niets |
| Besluit voorbereiden | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `besluit`, `motivering`, `eerderAkkoord`, `norm` (niets anders) |
| Voorstel toetsen en besluiten | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `akkoord`, `opmerking` (niets anders) |
| Aanvraag intrekken | `inwoner = actor()` | niets |
| Maand berekenen en betalen | `actor('rol') = 'systeem'` | `maand` (niets anders) |
| Inkomsten doorgeven | `inwoner = actor() OR (actor('rol') = 'medewerker' AND actor('team') = 'inkomen')` | `maand`, `inkomen`, `bewijs` (niets anders) |
| Verandering doorgeven | `inwoner = actor() OR partner = actor()` | `soort`, `per`, `toelichting` (niets anders) |
| Verandering verwerken | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `per`, `leefvorm`, `huisgenoten`, `vrijlating`, `motivering` (niets anders) |
| Ander rekeningnummer doorgeven | `inwoner = actor()` | `rekening` (niets anders) |
| Nieuw rekeningnummer controleren | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `akkoord`, `controle` (niets anders) |
| Uitkering opschorten | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `wat`, `dagen` (niets anders) |
| Gegevens aanleveren | `inwoner = actor()` | `bijlagen` (niets anders) |
| Opschorting opheffen | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | niets |
| Maatregel opleggen | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `gedraging`, `percentage`, `maanden`, `gehoord`, `motivering` (niets anders) |
| Heronderzoek afronden | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `uitkomst`, `verslag` (niets anders) |
| Uitkering beëindigen | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `per`, `reden`, `motivering` (niets anders) |
| Terugvordering besluiten | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `terugvorderen`, `bedrag`, `motivering` (niets anders) |
| Boete opleggen | `actor('rol') = 'medewerker' AND actor('team') = 'inkomen'` | `verwijtbaarheid`, `gehoord`, `motivering` (niets anders) |
| Aflossing verwerken | `actor('rol') = 'systeem'` | `bedrag` (niets anders) |

## Wie ziet wat, en waarom

### Eigen uitkering volgen

De inwoner en partner zien aanvraag, specificaties, besluiten en vorderingen.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: AVG art. 15 en Participatiewet, nog te toetsen
- **Aanvraag bijstandsuitkering** waar `inwoner = actor() OR partner = actor()`: alles: `inwoner`, `partner`, `gemeld`, `zoektermijnTot`, `ingediend`, `beslisTot`, `leefvorm`, `huisgenoten`, `kostendelers`, `inkomen`, `wisselendeInkomsten`, `vermogen`, `rekening`, `gewensteIngang`, `redenEerder`, `partnerAkkoord`, `gevraagd`, `gevraagdOp`, `herstelTot`, `aangeleverd`, `voorschotten`, `voorstel`, `status`, `team`, `behandelaar`, `uitkering`, `opdrachten`, `afgesloten`
- **Bijstandsuitkering** waar `inwoner = actor() OR partner = actor()`: alles: `inwoner`, `partner`, `aanvraag`, `ingang`, `einde`, `situaties`, `wisselendeInkomsten`, `inkomen`, `rekening`, `nieuweRekening`, `status`, `opschorting`, `maatregelen`, `gemeldeWijziging`, `laatsteHeronderzoek`, `opdrachten`, `telling`, `team`, `redenEinde`, `afgesloten`
- **Maandspecificatie** waar `inwoner = actor() OR partner = actor()`: alles: `inwoner`, `partner`, `uitkering`, `maand`, `norm`, `inkomen`, `vrijgelaten`, `maatregel`, `recht`, `reservering`, `inhouding`, `uitbetaald`, `status`, `herrekend`, `vakantiegeldBetaald`, `opgaveDoor`
- **Besluit bijstand** waar `inwoner = actor() OR partner = actor()`: alles: `inwoner`, `partner`, `zaak`, `soort`, `motivering`, `grondslag`, `bedrag`, `datum`, `voorbereid`, `door`, `rechtsmiddel`
- **Vordering op een uitkering** waar `inwoner = actor() OR partner = actor()`: alles: `inwoner`, `partner`, `uitkering`, `soort`, `bedrag`, `open`, `maanden`, `reden`, `status`, `motivering`, `verwijtbaarheid`, `betaling`, `op`

### Recht op bijstand vaststellen en uitvoeren

Team inkomen ziet het hele dossier.

- **Werkstap**: `inkomen` (verwerking https://example.org/demodam/verwerkingen/bijstand)
- **Wie**: `actor('team') = 'inkomen'`
- **Grondslag**: Participatiewet art. 7 en 53a, nog te toetsen
- **Aanvraag bijstandsuitkering** waar `true`: alles: `inwoner`, `partner`, `gemeld`, `zoektermijnTot`, `ingediend`, `beslisTot`, `leefvorm`, `huisgenoten`, `kostendelers`, `inkomen`, `wisselendeInkomsten`, `vermogen`, `rekening`, `gewensteIngang`, `redenEerder`, `partnerAkkoord`, `gevraagd`, `gevraagdOp`, `herstelTot`, `aangeleverd`, `voorschotten`, `voorstel`, `status`, `team`, `behandelaar`, `uitkering`, `opdrachten`, `afgesloten`
- **Bijstandsuitkering** waar `true`: alles: `inwoner`, `partner`, `aanvraag`, `ingang`, `einde`, `situaties`, `wisselendeInkomsten`, `inkomen`, `rekening`, `nieuweRekening`, `status`, `opschorting`, `maatregelen`, `gemeldeWijziging`, `laatsteHeronderzoek`, `opdrachten`, `telling`, `team`, `redenEinde`, `afgesloten`
- **Maandspecificatie** waar `true`: alles: `inwoner`, `partner`, `uitkering`, `maand`, `norm`, `inkomen`, `vrijgelaten`, `maatregel`, `recht`, `reservering`, `inhouding`, `uitbetaald`, `status`, `herrekend`, `vakantiegeldBetaald`, `opgaveDoor`
- **Besluit bijstand** waar `true`: alles: `inwoner`, `partner`, `zaak`, `soort`, `motivering`, `grondslag`, `bedrag`, `datum`, `voorbereid`, `door`, `rechtsmiddel`
- **Vordering op een uitkering** waar `true`: alles: `inwoner`, `partner`, `uitkering`, `soort`, `bedrag`, `open`, `maanden`, `reden`, `status`, `motivering`, `verwijtbaarheid`, `betaling`, `op`

### Een statusvraag beantwoorden

Het KCC ziet voortgang en termijn, geen inkomen of vermogen.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Aanvraag bijstandsuitkering** waar `inwoner = actor('contactPersoon')`: `status`, `gemeld`, `ingediend`, `beslisTot`, `herstelTot`

## Matrix: veld per werkstap

**Aanvraag bijstandsuitkering**

| Veld | mijn-zaken | inkomen | statuscontact |
|---|---|---|---|
| `inwoner` | ja | ja |  |
| `partner` | ja | ja |  |
| `inkomen` | ja | ja |  |
| `vermogen` | ja | ja |  |
| `rekening` | ja | ja |  |
| `voorstel` | ja | ja |  |
| `opdrachten` | ja | ja |  |

**Bijstandsuitkering**

| Veld | mijn-zaken | inkomen |
|---|---|---|
| `inwoner` | ja | ja |
| `partner` | ja | ja |
| `inkomen` | ja | ja |
| `rekening` | ja | ja |
| `nieuweRekening` | ja | ja |
| `opdrachten` | ja | ja |

**Maandspecificatie**

| Veld | mijn-zaken | inkomen |
|---|---|---|
| `inwoner` | ja | ja |
| `partner` | ja | ja |
| `norm` | ja | ja |
| `inkomen` | ja | ja |
| `vrijgelaten` | ja | ja |
| `maatregel` | ja | ja |
| `recht` | ja | ja |
| `reservering` | ja | ja |
| `inhouding` | ja | ja |
| `uitbetaald` | ja | ja |

**Besluit bijstand**

| Veld | mijn-zaken | inkomen |
|---|---|---|
| `inwoner` | ja | ja |
| `partner` | ja | ja |
| `bedrag` | ja | ja |

**Vordering op een uitkering**

| Veld | mijn-zaken | inkomen |
|---|---|---|
| `inwoner` | ja | ja |
| `partner` | ja | ja |
| `bedrag` | ja | ja |
| `open` | ja | ja |

## Nog open

- Maandspecificatie: geen bewaartermijn.
- Besluit bijstand: geen bewaartermijn.
- Vordering op een uitkering: geen bewaartermijn.
- Eigen uitkering volgen: grondslag nog niet vastgesteld ("AVG art. 15 en Participatiewet, nog te toetsen").
- Recht op bijstand vaststellen en uitvoeren: grondslag nog niet vastgesteld ("Participatiewet art. 7 en 53a, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
