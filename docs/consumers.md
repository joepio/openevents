# Consumers

Een consumer volgt de stroom van OpenEvents met een eigen cursor en reageert: hij schrijft een handeling terug of doet iets buiten het register, zoals een mail sturen. Reacties zitten zo niet in het register (zie [architectuur](architectuur.md)); later kunnen ze een module worden ([ADR-0007](adr/0007-modules-in-wasm.md)).

`crates/openevents-consumers` heeft er twee, in één binary (`openevents-consumers`):

| Consumer | Op | Doet |
|---|---|---|
| `klantcontact` | `nl.vng.gesprekken.gesprek.afgesloten` | registreert een klantcontact voor de inwoner (`nl.vng.klantcontacten.klantcontact.geregistreerd`), kanaal `gesprek`, met de zaak en het gesprek. Het event-id volgt uit het sluit-event, dus twee keer draaien slaat het één keer op. |
| `mail` | de eventtypes in een regelbestand | zoekt de inwoner (een pad in de resource, zoals `aanvrager.partij`), zoekt het e-mailadres (`nl.vng.klantcontacten.digitaaladres`) en stuurt een korte melding zonder inhoud: er is iets veranderd, kijk in uw omgeving (Wmebv). |

Het regelbestand (`examples/consumers/mail.json`):

```json
[ { "type": "nl.vng.vergunningen.aanvraag.", "partij": "aanvrager.partij",
    "onderwerp": "Nieuws over uw aanvraag {zaaknummer}",
    "tekst": "Er is iets veranderd in uw aanvraag {zaaknummer}. De status is nu: {status}.\n\nBekijk het in uw omgeving: {link}" } ]
```

`type` is een eventtype, of een voorvoegsel dat eindigt op een punt. In `onderwerp` en `tekst` staan velden van de resource tussen accolades, plus `{link}`.

## Draaien

```sh
OPENEVENTS_URL=http://localhost:8080 \
OPENEVENTS_TOKEN='Bearer dev:urn:openevents:consumers|rol=systeem' \
MAIL_RULES=examples/consumers/mail.json SMTP_HOST=localhost SMTP_PORT=1025 \
  cargo run -p openevents-consumers
```

| Variabele | Betekenis |
|---|---|
| `OPENEVENTS_URL` | het register (standaard `http://localhost:8080`) |
| `OPENEVENTS_TOKEN` | de Authorization-waarde; de consumer is een systeem-actor (`rol=systeem`) en moet door de regels van de handelingen |
| `CONSUMERS` | `klantcontact,mail` (standaard allebei) |
| `CONSUMERS_STATE` | bestand voor de cursor (standaard `consumers.cursor`); zonder bestand begint hij bij het huidige einde van het log |
| `MAIL_RULES`, `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM`, `PORTAL_URL` | mail; SMTP zonder TLS en zonder login, zoals Mailpit op DemoStack |

De consumer is at least once: mislukt een reactie, dan probeert hij hetzelfde event na 5 seconden opnieuw, en de cursor schuift pas op na succes.

## Nog niet

- SMTP met TLS en login, voor echte mail.
- Een bewijs van de mail als event (Wmebv vraagt dat de gemeente kan laten zien dat ze heeft gemeld).
- Het automatische antwoord en het automatisch sluiten van gesprekken (zie [profielen](profielen.md#reacties-horen-bij-consumers)).
