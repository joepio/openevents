# Privacyoverzicht: Subsidie aanvragen voor een activiteit (boven 50.000 euro)

Gegenereerd door `node diensten/privacy.mjs subsidie` uit het profiel `nl.vng.subsidie` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Subsidieaanvraag | `aanvrager` | Identificerend |  | 10 jaar na afgesloten |
| Subsidieaanvraag | `rekening` | Financieel |  | 10 jaar na afgesloten |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Subsidie aanvragen | `actor('rol') = 'organisatie'` | `regeling`, `activiteit`, `bedrag`, `begroting`, `onderbouwing`, `rekening`, `bijlagen`, `vorige` (niets anders) |
| Oppakken en contactpersoon worden | `actor('rol') = 'medewerker' AND actor('team') = 'subsidies' AND status = 'volledigheid' AND contactpersoon IS NULL` | niets |
| Om aanvulling vragen | `contactpersoon = actor() AND status = 'volledigheid'` | `wat`, `termijnDagen` (niets anders) |
| Aanvraag aanvullen | `kvk = actor('kvk') AND status = 'aanvullen'` | `bijlagen`, `toelichting` (niets anders) |
| Niet in behandeling nemen | `(contactpersoon = actor() OR actor('rol') = 'systeem') AND status IN ('volledigheid','aanvullen')` | `reden` |
| Volledig en ontvankelijk verklaren | `contactpersoon = actor() AND status = 'volledigheid'` | niets |
| Alle toetsen afgerond | `actor('rol') = 'systeem' AND status = 'toetsen'` | `toetsen` |
| Besluit voorstellen | `contactpersoon = actor() AND status = 'voorstel'` | `besluit`, `bedrag`, `motivering`, `voorwaarden` (niets anders) |
| Agenderen voor het college | `actor('rol') = 'medewerker' AND actor('team') = 'bestuursondersteuning' AND status = 'college' AND collegeDatum IS NULL` | `vergadering` (niets anders) |
| Besluit vastleggen | `(actor('rol') = 'medewerker' AND actor('team') = 'subsidies' AND status = 'besluiten' AND voorgesteldDoor <> actor()) OR (actor('rol') = 'medewerker' AND actor('team') = 'bestuursondersteuning' AND status = 'college' AND collegeDatum IS NOT NULL)` | `uitkomst`, `motivering` (niets anders) |
| Uitbetaling geboekt | `actor('rol') = 'systeem'` | `bedrag` |
| Wijziging in de activiteit melden | `kvk = actor('kvk') AND status = 'verleend'` | `omschrijving`, `nieuweDatum` (niets anders) |
| Wijziging beoordelen | `contactpersoon = actor() AND status = 'verleend'` | `uitkomst`, `toelichting` (niets anders) |
| Verantwoording afleggen | `kvk = actor('kvk') AND status = 'verleend'` | `kosten`, `opbrengsten`, `verslag`, `financieelVerslag` (niets anders) |
| Subsidie vaststellen | `contactpersoon = actor() AND status = 'vaststellen'` | `bedrag`, `motivering` (niets anders) |
| Laat weten hoe het ging | `kvk = actor('kvk') AND status IN ('vastgesteld','afgewezen','buiten-behandeling')` | `score`, `opmerking` (niets anders) |
| Aanvraag intrekken | `kvk = actor('kvk') AND status IN ('volledigheid','aanvullen','toetsen','voorstel','besluiten')` | niets |

## Wie ziet wat, en waarom

### Eigen aanvraag inzien en bijhouden

Wie namens de organisatie inlogt (eHerkenning), ziet de aanvragen van die organisatie, de uitbetalingen en de betaaltaken.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'organisatie'`
- **Grondslag**: Awb titel 4.2 en de gemeentelijke subsidieverordening, nog te toetsen
- **Subsidieaanvraag** waar `kvk = actor('kvk')`: alles: `aanvrager`, `kvk`, `organisatie`, `regeling`, `activiteit`, `jaar`, `bedrag`, `begroting`, `onderbouwing`, `rekening`, `bijlagen`, `vorige`, `ontvankelijkheid`, `status`, `ingediend`, `team`, `contactpersoon`, `contactpersoonNaam`, `aanvulling`, `reden`, `ontvankelijkOp`, `beslisTot`, `toetsen`, `voorstel`, `voorgesteldDoor`, `collegeDatum`, `besloten`, `beslotenDoor`, `besluitorgaan`, `motivering`, `verleend`, `voorschot`, `uitbetaald`, `verantwoordenVoor`, `wijziging`, `verantwoording`, `vastgesteldBedrag`, `vastgesteldDoor`, `vaststellingMotivering`, `feedback`, `afgesloten`
- **uitbetaling** waar `kvk = actor('kvk')`: alles: 

### Subsidieaanvraag behandelen en besluiten

Team subsidies behandelt de aanvraag, ziet de uitkomst van alle toetsen en stelt het besluit voor. Geen rekeningnummer op de uitbetaling.

- **Werkstap**: `subsidie-behandelen` (verwerking https://example.org/demodam/verwerkingen/subsidies)
- **Wie**: `actor('rol') = 'medewerker' AND actor('team') <> 'financien'`
- **Grondslag**: Awb art. 4:21 e.v., nog te toetsen
- **Subsidieaanvraag** waar `team = actor('team')`: alles: `aanvrager`, `kvk`, `organisatie`, `regeling`, `activiteit`, `jaar`, `bedrag`, `begroting`, `onderbouwing`, `rekening`, `bijlagen`, `vorige`, `ontvankelijkheid`, `status`, `ingediend`, `team`, `contactpersoon`, `contactpersoonNaam`, `aanvulling`, `reden`, `ontvankelijkOp`, `beslisTot`, `toetsen`, `voorstel`, `voorgesteldDoor`, `collegeDatum`, `besloten`, `beslotenDoor`, `besluitorgaan`, `motivering`, `verleend`, `voorschot`, `uitbetaald`, `verantwoordenVoor`, `wijziging`, `verantwoording`, `vastgesteldBedrag`, `vastgesteldDoor`, `vaststellingMotivering`, `feedback`, `afgesloten`
- **toets** waar `eigenaar = actor('team')`: alles: 
- **uitbetaling** waar `true`: `zaak`, `aan`, `kvk`, `bedrag`, `omschrijving`, `status`, `uitgevoerdOp`, `kenmerk`

### Een eigen toets uitvoeren

Bibob, juridisch en financiën zien de aanvraag zonder rekeningnummer en aanvrager, en alleen de eigen toets.

- **Werkstap**: `toetsen` (verwerking https://example.org/demodam/verwerkingen/subsidies-toetsen)
- **Wie**: `actor('team') IN ('bibob','juridisch','financien')`
- **Grondslag**: Wet Bibob; staatssteunregels; nog te toetsen
- **Subsidieaanvraag** waar `status IN ('toetsen','voorstel','besluiten','college','verleend','vaststellen','vastgesteld')`: `organisatie`, `kvk`, `regeling`, `activiteit`, `bedrag`, `begroting`, `onderbouwing`, `bijlagen`, `status`
- **toets** waar `team = actor('team')`: alles: 

### Collegevoorstel agenderen en besluit vastleggen

Bestuursondersteuning ziet voorstel en toetsuitkomsten, geen rekeningnummer.

- **Werkstap**: `college` (verwerking https://example.org/demodam/verwerkingen/collegebesluiten)
- **Wie**: `actor('team') = 'bestuursondersteuning'`
- **Grondslag**: Gemeentewet art. 160; mandaatregeling; nog te toetsen
- **Subsidieaanvraag** waar `status IN ('college','verleend','afgewezen')`: `organisatie`, `kvk`, `regeling`, `activiteit`, `bedrag`, `begroting`, `onderbouwing`, `bijlagen`, `status`, `toetsen`, `voorstel`, `voorgesteldDoor`, `collegeDatum`, `besloten`, `besluitorgaan`

### Voorschot en restant uitbetalen

Financiën ziet de betaalopdracht met rekeningnummer, niet de inhoud van de aanvraag.

- **Werkstap**: `uitbetalen` (verwerking https://example.org/demodam/verwerkingen/uitbetalingen)
- **Wie**: `actor('rol') = 'medewerker' AND actor('team') = 'financien'`
- **Grondslag**: Awb art. 4:95 (voorschot), nog te toetsen
- **uitbetaling** waar `true`: alles: 

### Statusvraag beantwoorden

Het KCC ziet status, termijn en contactpersoon; geen bedragen, onderbouwing of rekeningnummer.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: Dienstverlening; nog te toetsen
- **Subsidieaanvraag** waar `true`: `organisatie`, `regeling`, `activiteit`, `status`, `ingediend`, `beslisTot`, `contactpersoonNaam`, `collegeDatum`, `verantwoordenVoor`

## Matrix: veld per werkstap

**Subsidieaanvraag**

| Veld | mijn-zaken | subsidie-behandelen | toetsen | college | statuscontact |
|---|---|---|---|---|---|
| `aanvrager` | ja | ja |  |  |  |
| `rekening` | ja | ja |  |  |  |

## Nog open

- Eigen aanvraag inzien en bijhouden: grondslag nog niet vastgesteld ("Awb titel 4.2 en de gemeentelijke subsidieverordening, nog te toetsen").
- Subsidieaanvraag behandelen en besluiten: grondslag nog niet vastgesteld ("Awb art. 4:21 e.v., nog te toetsen").
- Een eigen toets uitvoeren: grondslag nog niet vastgesteld ("Wet Bibob; staatssteunregels; nog te toetsen").
- Collegevoorstel agenderen en besluit vastleggen: grondslag nog niet vastgesteld ("Gemeentewet art. 160; mandaatregeling; nog te toetsen").
- Voorschot en restant uitbetalen: grondslag nog niet vastgesteld ("Awb art. 4:95 (voorschot), nog te toetsen").
- Statusvraag beantwoorden: grondslag nog niet vastgesteld ("Dienstverlening; nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
