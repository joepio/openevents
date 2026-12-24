# Kanalen: handelen namens een gebruiker

Een kanaal is een app of dienst waarlangs inwoners iets doen, zonder dat ze bij de
gemeente inloggen: meldhet.chat, een KCC-tool, een buurtapp. Het kanaal kent zijn
gebruikers (vaak pseudoniem); OpenEvents kent alleen het kanaal.

## Hoe het werkt

Het kanaal krijgt een token (OIDC client credentials, of `OPENEVENTS_API_TOKENS`)
met twee claims:

| claim       | voorbeeld                         | betekenis                                          |
|-------------|-----------------------------------|----------------------------------------------------|
| `namens`    | `https://meldhet.chat/melder/%`   | LIKE-patroon: voor welke ids het kanaal mag handelen |
| `namensRol` | `inwoner` (standaard)             | de rol van die gebruikers                          |

**Namens één gebruiker.** Met de header `OpenEvents-Namens: https://meldhet.chat/melder/7f3a`
draait het verzoek als die gebruiker: `actor()` is die id, `actor('rol')` is
`inwoner`, `actor('kanaal')` is de id van het kanaal. Alle gewone regels gelden dus
per gebruiker: `melder = actor()`, `mine`, `GET /handelingen`. Een id buiten het
patroon geeft 401. Dit is RFC 8693 token exchange (`sub` is de gebruiker, `act` het
kanaal), maar zonder rondje langs een IdP die deze gebruikers niet kent.

**Als zichzelf.** Zonder header is het kanaal zichzelf. Een profiel kan het kanaal
alles laten zien wat zijn gebruikers zien, met `LIKE`:

```
"read": "melder = actor() OR melder LIKE actor('namens') OR actor('rol') IN (...)",
"mine": "melder = actor() OR melder LIKE actor('namens')"
```

Zo leest het kanaal met één eventstroom (`GET /events` met `mine`) alles over al zijn
gebruikers: status, berichten (`openevents.bericht`, `aan`) en taken (`voor`). Het
basisprofiel doet dit voor berichten en taken; `nl.vng.openbareruimte` voor meldingen
en aanvullingen.

## Bijlagen

`POST /bijlagen` met de bytes en een `Content-Type` (jpeg, png, webp, heic, pdf, mp4;
max 10 MB) geeft `{ "url": "/bijlagen/<id>" }`. Die URL gaat mee in de handeling, zoals
`fotos` van een melding. `GET /bijlagen/<id>` geeft het bestand, met een token van
wie de melding mag lezen (het kanaal zelf, of namens de melder). De URL alleen is niet
genoeg. Plaats de bijlage als kanaal of namens dezelfde gebruiker als de handeling: een
bijlage van een ander wordt geweigerd (422). In het API Lab is een bijlage een informatieobject in de
Documenten API; dit endpoint staat daarvoor in zolang OpenEvents er geen heeft. Nog
niet: bewaartermijn, wissen met de zaak, virusscan.

## Voorbeeld: meldhet.chat

1. `POST /modules/openbareruimte/vragen/voorstel`: wie gaat erover, welk team,
   streefdatum, al gemeld?
2. `POST /bijlagen` per foto.
3. `POST /events` met `nl.vng.openbareruimte.melding.gedaan`, header
   `OpenEvents-Namens`, CloudEvent-id afgeleid van de request-id van de app (dubbel
   versturen is dan dezelfde handeling).
4. Eventstroom als kanaal: bij elk event over een eigen zaak leest het kanaal die zaak
   opnieuw met één query, namens de melder: de melding, de berichten (`include`) en
   wat de melder nu mag (`include` met `{ "handelingen": true }`):

   ```json
   { "type": "nl.vng.openbareruimte.melding", "mine": true,
     "filter": "subject = 'https://melden.ontola.io/reports/M-7F3A'",
     "include": [ { "type": "openevents.bericht", "via": "zaak", "as": "berichten" },
                  { "handelingen": true } ] }
   ```

Test: `examples/modules/openbareruimte/tests/kanaal-namens-aanvullen.json`.
