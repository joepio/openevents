# KISS tegen Open Klant en tegen OpenEvents

Kan OpenEvents Open Klant vervangen zonder dat KISS iets merkt? Deze test doet de
Klantinteracties-aanroepen van KISS 3.2.0, in de volgorde van KISS (nagebouwd uit
`src/services/openklant2/service.ts` en de BFF van KISS), en vergelijkt de antwoorden.

```sh
python3 kiss_replay.py <basis tot en met /api/v1> <token> runs/<naam>.json
python3 vergelijk.py runs/openklant.json runs/<naam>.json
```

De replay: klant zoeken op BSN, partij en identificator aanmaken, medewerker-actor,
klantcontact, koppeling actor, betrokkene, zaak als onderwerpobject, digitaal adres,
afdeling-actor, contactverzoek (interne taak), en dan het klantbeeld: betrokkenen,
klantcontact met alles erbij, klantcontacten van de klant en bij de zaak, zoeken op
e-mail en een lege KvK-zoekvraag. 19 tot 22 aanroepen.

`vergelijk.py` kijkt per aanroep naar status, aantal resultaten en de velden die KISS
leest. Waarden (uuids, tijden) tellen niet.

## Uitkomst (7 december 2026, Open Klant 2.17.0 in DemoStack kern)

| Run | Gelukt | Gelijk voor KISS |
|---|---|---|
| Open Klant zelf (referentie) | 18 van 19 | |
| OpenEvents, stand **ertussen** (Open Klant erachter) | 18 van 19 | 18 van 18 |
| OpenEvents, stand **zelf** | 20 van 20 | 18 van 18 |
| OpenEvents **zelf, na overstap** (ertussen, import, upstream uit) | 20 van 20 | 18 van 18 |

De ene fout is van Open Klant: het contactverzoek geeft een 500, omdat KISS
`"nummer": ""` stuurt en Open Klant 2.17.0 een leeg nummer maar één keer accepteert. In
de stand ertussen gaat die fout door, zoals het hoort; in de stand zelf nummert
OpenEvents het verzoek. Zie docs/klantinteracties.md.

Overstap: na `POST /klantinteracties/import` had het register dezelfde aantallen als
Open Klant (9 partijen, 14 klantcontacten, 13 betrokkenen, 7 actoren, 2 interne taken),
en gaf zoeken op BSN dezelfde partij met dezelfde uuid.

Niet getest: KISS zelf in een browser. De replay volgt de broncode; een run met de echte
KISS tegen de façade op DemoStack is de volgende stap.
