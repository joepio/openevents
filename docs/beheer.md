# Beheer

## Backup en herstel

- `OPENEVENTS_BACKUP_DIR`: map voor backups. OpenEvents schrijft dan elke `OPENEVENTS_BACKUP_HOURS` uur (standaard 24) de hele opslag naar `openevents-{tijd}.jsonl`, in één leestransactie, dus consistent terwijl de server draait. De laatste zeven blijven staan.
- `OPENEVENTS_RESTORE`: pad naar zo'n bestand. Bij het opstarten laadt OpenEvents het in, maar alleen als de opslag leeg is (een nieuwe datamap). Daarna start alles zoals gewoonlijk, inclusief het opnieuw opbouwen van indexen als profielen veranderd zijn.
- Een backup bevat alles, ook persoonsgegevens. Geef de map dezelfde bescherming als de datamap, en houd de bewaartermijn van backups kort: verwijderen (zie [wissen.md](wissen.md)) werkt pas door in backups als de oude backups weg zijn.
- Het hele bestand gaat door het geheugen. Dat is prima tot een paar GB; daarboven is een stromende export nodig.

## Monitoring

- `GET /health` geeft `ok` als de opslag antwoordt, anders 503. Geschikt als healthcheck in Docker of Kubernetes.
- `GET /metrics` in Prometheus-formaat, zonder persoonsgegevens:

| Metriek | Waar je op let |
|---|---|
| `openevents_events_total` | groeit het log nog? |
| `openevents_last_event_timestamp_seconds` | wanneer kwam het laatste event? |
| `openevents_notificaties_total{outcome}` | `failed` hoort niet te groeien; Open Notificaties probeert opnieuw |
| `openevents_last_notificatie_timestamp_seconds` | stilte terwijl er wel zaken veranderen = abonnement kwijt |
| `openevents_abonnement_checked_timestamp_seconds` | elke 5 minuten bijgewerkt als het abonnement bij Open Notificaties klopt |
| `openevents_last_backup_timestamp_seconds` | ouder dan een dag = backup mislukt |
| `openevents_stream_clients` | open SSE-verbindingen |
| `openevents_purged_total` | verwijderd door bewaartermijn of `DELETE` |

## Inloggen

De werkplek en Mijn Overheid loggen in met OIDC (authorization code met PKCE, een publieke
client): zet `OPENEVENTS_OIDC_ISSUER`, `OPENEVENTS_OIDC_AUDIENCE` en de client id (zie
[aansluiten.md](aansluiten.md)), en zet `OPENEVENTS_DEV_AUTH` uit. De regels in de profielen
lezen claims uit het token: een medewerker heeft `rol` (`medewerker`, `kcc`) en `team`; in
Keycloak zijn dat twee protocol mappers op gebruikersattributen of groepen. De persona's in
de keuzelijst bestaan alleen met `OPENEVENTS_DEV_AUTH`.

## Beveiliging

- Bijlagen (`/bijlagen/{id}`) hebben een willekeurige id van 128 bits en geen leesregel: wie
  de link heeft, kan het bestand openen. Daarom staan ze nooit in een url die naar buiten gaat.
  Een bijlage draait niets: elk bestand behalve een PDF komt met een sandbox als
  Content-Security-Policy, en geen andere site mag het in een frame tonen.
- Een verwijderd document blijft als bestand staan (de tijdlijn wijst ernaar). Ook na de
  bewaartermijn blijft het bestand nog staan: de opslag wist de resource, niet de map met
  bijlagen. Dat opruimen is nog te bouwen.
- Adressen zoeken gaat via de server (`/werkplek/adres`), alleen met een token: PDOK ziet de
  zoektekst, niet wie zoekt of bij welke zaak.
- Nog te doen: een Content-Security-Policy voor de werkplek zelf (die heeft nu scripts in de
  pagina), een rate limit per gebruiker, en een review door een externe partij.

## Drukte

`node werkplek/drukte.mjs [aantal]` start een lege OpenEvents, laadt zoveel meldingen
(standaard 20.000) en meet wat de werkplek doet. Gemeten op een MacBook, 18 december 2026:

| Wat | 2.000 meldingen | 20.000 meldingen |
|---|---|---|
| Laden (met taken en wekkers, via de module) | 72 per seconde | 26 per seconde |
| Open taken van het team, 100 per pagina | 3 ms | 8 ms |
| De werkplek: lijst met zaken | 38 ms | 60 ms |
| De werkplek: een zaak | 64 ms | 60 ms |
| Alle open taken in pagina's van 500 | 33 ms | 931 ms |
| De werkplek: overzicht van het team | 77 ms | 1,3 s |

Lezen blijft snel. Twee dingen schalen nog niet: schrijven wordt trager naarmate er meer staat
(een melding met de module erbij), en het overzicht haalt alle open taken op om te tellen. Bij
een team met tienduizenden open taken is een telling op de server nodig (`total` in de query).
De lijst met zaken toont hooguit 200 zaken per soort en zegt het als er meer zijn; filters maken
de lijst kleiner.

