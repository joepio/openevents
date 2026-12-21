# DSO-koppeling: Omgevingsloket, samenwerken en DROP

Een aanvraag omgevingsvergunning komt binnen via het Omgevingsloket. Ketenpartners
(veiligheidsregio, waterschap, RCE) adviseren via de samenwerkfunctionaliteit, en de
kennisgevingen gaan naar officielebekendmakingen.nl. De koppeling met het DSO-LV
(Digitaal Stelsel Omgevingswet, landelijke voorziening) is in OpenEvents echt: ze praat
over HTTP en kent alleen een adres en een sleutel. Het DSO-LV in de tests en de demo is
**fictief**: [`openevents-dso-proef`](../crates/openevents-dso-proef) speelt de drie
koppelvlakken na, met het gedrag waar een koppeling op stukloopt.

```
Omgevingsloket ──triggerbericht──> POST /dso/verzoeknotificatie
                                       │  verzoek + nieuwe documenten ophalen
                                       ▼
                     handeling als rol dso (aanvraag.ingediend, dso-aangevuld, ingetrokken)
                                       │
               module omgevingsvergunning (de regels)
                                       │  stand in het register: advies extern gevraagd,
                                       ▼  publicatie, doorgestuurd
                     dso::synchroniseer (elke 30 s)
                       ├─ samenwerking + actieverzoek ──> SWF ──> ketenpartner
                       ├─ notificaties ophalen <──────── SWF <── gereedgemeld / geweigerd
                       ├─ kennisgeving ─────────────────> DROP
                       └─ doorsturen ───────────────────> Verzoeken afhandelen
```

## Wat er gebeurt

**Binnen.** Het DSO-LV meldt met een triggerbericht (`verzoeknummer`, `versie`, `soort`)
dat er een verzoek is. De koppeling:

1. legt het bericht vast als `openevents.koppelbericht` (zonder de inhoud van het verzoek:
   daar staan persoonsgegevens in);
2. haalt die versie van het verzoek op;
3. vertaalt de activiteiten naar die van de gemeente met
   [`crates/openevents-server/src/dso-koppeling.json`](../crates/openevents-server/src/dso-koppeling.json). Een onbekende activiteit
   is een fout met een reden die zegt wat te doen, nooit een stille gok;
4. zoekt het adres in de BAG op postcode en huisnummer, zodat de module het
   monumentenregister kan lezen;
5. haalt alleen documenten op die de zaak nog niet heeft met dezelfde hash, controleert de
   hash en bewaart ze als bijlage;
6. doet de handeling als het Omgevingsloket: `aanvraag.ingediend` (en haalt het verzoek uit
   de werkmap), `aanvraag.dso-aangevuld` of `aanvraag.ingetrokken`. De module beslist; een
   weigering komt als reden in het koppelbericht.

Hetzelfde triggerbericht twee keer geeft één zaak.

**Buiten.** Wat naar buiten moet, staat als stand in het register: een extern advies dat
nog niet is uitgezet, een publicatie zonder kennisgeving, een verzoek dat is doorgestuurd
maar nog niet bevestigd. `dso::synchroniseer` zoekt dat op, verstuurt het en legt de
bevestiging vast met een handeling (`advies.actieverzoek-uitgezet`,
`publicatie.aangeleverd`, `aanvraag.doorsturen-bevestigd`). Zo is het register de
wachtrij: na een storing gaat het vanzelf verder. Elk verzoek aan het DSO-LV draagt een
`referentie` (de zaak, het advies, de publicatie), zodat een herhaling niets dubbel maakt.

**Antwoord van een ketenpartner.** De koppeling haalt de notificaties van de
samenwerkfunctionaliteit op. Bij een gereedgemeld actieverzoek haalt ze de berichten en
documenten op, doet `advies.extern-ontvangen` en zet het actieverzoek op `GEREED`. Een
bericht heeft geen veld voor het oordeel. Noemt de tekst het duidelijk (positief, negatief,
met voorwaarden), dan neemt de koppeling dat over; anders, of bij een geweigerd
actieverzoek, wordt het `zie-toelichting` en krijgt de behandelaar een taak om het te
duiden (`advies.geduid`).

## Functioneel beheer

| Wat | Hoe |
|---|---|
| Berichtenverkeer inzien (FB8) | `POST /query` op `openevents.koppelbericht`: richting, soort, sleutel, status, reden, pogingen, zaak, aantal opgehaalde documenten. Alleen functioneel beheer en beheerders lezen het. |
| Uitgevallen bericht opnieuw verwerken (FB13) | `POST /dso/berichten/{id}/opnieuw`. Alleen bij status `fout`; wie het deed, staat erbij. |
| Status van de koppeling (WNS14) | `GET /dso/status`: bereikbaar bij de laatste ronde, aantal fouten, tot welke notificatie gelezen. |

## Instellen

| Variabele | |
|---|---|
| `OPENEVENTS_DSO_URL` | basis-URL van het DSO-LV (of de proef) |
| `OPENEVENTS_DSO_API_KEY` | sleutel naar het DSO-LV |
| `OPENEVENTS_DSO_TRIGGER_KEY` | sleutel die bij een triggerbericht hoort; verplicht |
| `OPENEVENTS_DSO_KOPPELING` | eigen vertaaltabel, anders `crates/openevents-server/src/dso-koppeling.json` |
| `OPENEVENTS_DSO_INTERVAL` | seconden tussen twee rondes, standaard 30 |

Lokaal, met de proef:

```sh
DSO_PROEF_AFLEVEREN=http://localhost:8080/dso/verzoeknotificatie DSO_PROEF_AFLEVERSLEUTEL=geheim \
  cargo run -p openevents-dso-proef &
OPENEVENTS_DSO_URL=http://127.0.0.1:8215 OPENEVENTS_DSO_API_KEY=fictieve-sleutel-dso-demodam \
  OPENEVENTS_DSO_TRIGGER_KEY=geheim cargo run -p openevents-server
```

Een verzoek indienen als initiatiefnemer gaat met `POST /proef/verzoeken`; een
ketenpartner antwoordt met `POST /proef/actieverzoeken/{id}/gereedmelden`. Zie de
ketentest [`tests/dso.rs`](../crates/openevents-server/tests/dso.rs) voor complete
voorbeelden.

## Wat de proef wel en niet is

De proef volgt de gepubliceerde beschrijvingen in vorm, niet in elk veld:

| In werkelijkheid | In de proef |
|---|---|
| Triggerbericht in STAM (XML) over Digikoppeling ebMS, via een integratievoorziening | JSON over HTTPS met een sleutel. Wie ebMS ontvangt, zet het om en roept `/dso/verzoeknotificatie` aan. |
| Aanvrager met BSN of KvK-nummer | `aanvrager.identificatie` als id van een persoon in OpenEvents. De vertaling van BSN naar die id hoort bij dezelfde dienst als bij de [BRP](brp.md). |
| Notificaties van de SWF op `eventDatumTijd` | op `volgnummer`, zodat twee gebeurtenissen in dezelfde milliseconde niet wegvallen |
| Activiteiten uit de stelselcatalogus met hun identificatie | op naam, uit de vertaaltabel |
| Rechten op documenten in een samenwerking | nog niet (GVO38) |
| Kennisgeving als STOP-document naar DROP | titel en tekst, met een fictieve URL |

Nog niet gebouwd: een samenwerking sluiten of verwijderen, documenten delen naar de
samenwerking, de ebMS-ontvanger zelf, en verzoeken zoeken op geometrie (VRG30).
