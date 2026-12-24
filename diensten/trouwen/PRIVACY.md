# Privacyoverzicht: Trouwen of partnerschap regelen

Gegenereerd door `node diensten/privacy.mjs trouwen` uit het profiel `nl.vng.burgerlijkestand` 0.1.0, de doelbindingen 0.1.0 en de blueprint 0.1.0. Niet met de hand aanpassen. De grondslagen zijn voorbeelden en nog niet juridisch getoetst.

## Welke gegevens

| Gegeven | Veld | Categorie | Bijzonder | Bewaren |
|---|---|---|---|---|
| Huwelijk of partnerschap | `partner1` | Identificerend |  | 1 jaar na afgesloten |
| Huwelijk of partnerschap | `partner2` | Identificerend |  | 1 jaar na afgesloten |
| Huwelijk of partnerschap | `getuigen` | Identificerend |  | 1 jaar na afgesloten |

## Wie schrijft wat

| Handeling | Wie mag | Wat komt erin |
|---|---|---|
| Trouwlocatie vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'burgerzaken'` | `naam`, `tarief`, `tariefWeekend`, `dagen`, `van`, `tot`, `gratis`, `actief` (niets anders) |
| Trouwambtenaar vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'burgerzaken'` | `naam`, `actor`, `talen`, `dagen`, `actief` (niets anders) |
| Voorgenomen huwelijk melden | `actor('rol') = 'inwoner'` | `soort`, `partner`, `naamgebruik` (niets anders) |
| Meetekenen | `partner2 = actor()` | `naamgebruik` (niets anders) |
| Stukken opvragen | `actor('rol') = 'medewerker' AND actor('team') = 'burgerzaken'` | `stukken` (niets anders) |
| Stukken aanleveren | `partner1 = actor() OR partner2 = actor()` | `bijlagen` (niets anders) |
| Melding controleren | `actor('rol') = 'medewerker' AND actor('team') = 'burgerzaken'` | `akkoord`, `motivering` (niets anders) |
| Ontheffing van de wachttijd vastleggen | `actor('rol') = 'medewerker' AND actor('team') = 'burgerzaken'` | `motivering` (niets anders) |
| Datum en locatie kiezen | `partner1 = actor() OR partner2 = actor() OR (actor('rol') = 'medewerker' AND actor('team') = 'burgerzaken')` | `op`, `locatie`, `babs` (niets anders) |
| Getuigen opgeven | `partner1 = actor() OR partner2 = actor() OR (actor('rol') = 'medewerker' AND actor('team') = 'burgerzaken')` | `getuigen` (niets anders) |
| Huwelijk voltrekken | `babsActor = actor() OR (actor('rol') = 'medewerker' AND actor('team') = 'burgerzaken')` | `jaWoord`, `getuigenAanwezig` (niets anders) |
| Annuleren | `partner1 = actor() OR partner2 = actor()` | niets |
| Melding verlopen | `actor('rol') = 'systeem'` | niets |

## Wie ziet wat, en waarom

### Eigen huwelijk regelen

Beide partners zien dezelfde melding.

- **Werkstap**: `mijn-zaken` (verwerking https://example.org/demodam/verwerkingen/mijn-zaken)
- **Wie**: `actor('rol') = 'inwoner'`
- **Grondslag**: BW boek 1 titel 5, nog te toetsen
- **Huwelijk of partnerschap** waar `partner1 = actor() OR partner2 = actor()`: alles: `partner1`, `partner2`, `soort`, `meegetekend`, `gemeld`, `vanaf`, `geldigTot`, `nummer`, `naamgebruik1`, `naamgebruik2`, `stukkenNodig`, `stukken`, `controle`, `ontheffing`, `op`, `tot`, `locatie`, `babs`, `babsActor`, `leges`, `getuigen`, `voltrokken`, `team`, `status`, `afgesloten`
- **Trouwlocatie** waar `true`: alles: `naam`, `tarief`, `tariefWeekend`, `dagen`, `van`, `tot`, `gratis`, `actief`
- **Trouwambtenaar** waar `true`: alles: `naam`, `actor`, `talen`, `dagen`, `actief`

### Meldingen controleren

Burgerzaken ziet de hele melding.

- **Werkstap**: `burgerzaken` (verwerking https://example.org/demodam/verwerkingen/trouwen)
- **Wie**: `actor('team') = 'burgerzaken'`
- **Grondslag**: BW boek 1 titel 5, nog te toetsen
- **Huwelijk of partnerschap** waar `true`: alles: `partner1`, `partner2`, `soort`, `meegetekend`, `gemeld`, `vanaf`, `geldigTot`, `nummer`, `naamgebruik1`, `naamgebruik2`, `stukkenNodig`, `stukken`, `controle`, `ontheffing`, `op`, `tot`, `locatie`, `babs`, `babsActor`, `leges`, `getuigen`, `voltrokken`, `team`, `status`, `afgesloten`
- **Trouwlocatie** waar `true`: alles: `naam`, `tarief`, `tariefWeekend`, `dagen`, `van`, `tot`, `gratis`, `actief`
- **Trouwambtenaar** waar `true`: alles: `naam`, `actor`, `talen`, `dagen`, `actief`

### Een ceremonie voltrekken

De trouwambtenaar ziet alleen de eigen ceremonies, zonder controle of leges.

- **Werkstap**: `ceremonie` (verwerking https://example.org/demodam/verwerkingen/trouwen)
- **Wie**: `babsActor = actor() AND actor('team') <> 'burgerzaken'`
- **Grondslag**: BW art. 1:63 en 1:67, nog te toetsen
- **Huwelijk of partnerschap** waar `babsActor = actor()`: `nummer`, `soort`, `partner1`, `partner2`, `naamgebruik1`, `naamgebruik2`, `op`, `tot`, `locatie`, `babs`, `getuigen`, `status`
- **Trouwlocatie** waar `true`: alles: `naam`, `tarief`, `tariefWeekend`, `dagen`, `van`, `tot`, `gratis`, `actief`

### Een statusvraag beantwoorden

Het KCC ziet voortgang en datum.

- **Werkstap**: `statuscontact` (verwerking https://example.org/demodam/verwerkingen/klantcontact)
- **Wie**: `actor('rol') = 'kcc'`
- **Grondslag**: AVG art. 6 lid 1 onder e, nog te toetsen
- **Huwelijk of partnerschap** waar `partner1 = actor('contactPersoon') OR partner2 = actor('contactPersoon')`: `nummer`, `status`, `op`, `locatie`, `geldigTot`

## Matrix: veld per werkstap

**Huwelijk of partnerschap**

| Veld | mijn-zaken | burgerzaken | ceremonie | statuscontact |
|---|---|---|---|---|
| `partner1` | ja | ja | ja |  |
| `partner2` | ja | ja | ja |  |
| `getuigen` | ja | ja | ja |  |

## Nog open

- Trouwlocatie: geen bewaartermijn.
- Trouwambtenaar: geen bewaartermijn.
- Eigen huwelijk regelen: grondslag nog niet vastgesteld ("BW boek 1 titel 5, nog te toetsen").
- Meldingen controleren: grondslag nog niet vastgesteld ("BW boek 1 titel 5, nog te toetsen").
- Een ceremonie voltrekken: grondslag nog niet vastgesteld ("BW art. 1:63 en 1:67, nog te toetsen").
- Een statusvraag beantwoorden: grondslag nog niet vastgesteld ("AVG art. 6 lid 1 onder e, nog te toetsen").
- De leesfilters uit de doelbindingen worden nog niet door de engine afgedwongen; de veldenlijsten wel (als veldregels in het profiel).
- Lezen wordt nog niet per doel gelogd (Logboek Dataverwerkingen).
