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

## Fouten en feedback (Sentry of GlitchTip)

Standaard uit: zonder `OPENEVENTS_SENTRY_DSN` gaat er niets naar buiten en is er geen
feedbackknop. Wie OpenEvents beheert, kiest zelf een Sentry (sentry.io of
eigen beheer) of een [GlitchTip](https://glitchtip.com/), die hetzelfde protocol spreekt.

| Variabele | |
|---|---|
| `OPENEVENTS_SENTRY_DSN` | de DSN van het project, `https://sleutel@host/project` |
| `OPENEVENTS_OMGEVING` | zoals `demo` of `productie` (standaard `productie`) |
| `OPENEVENTS_RELEASE` | de versie, liefst de commit; de Dockerfile zet hem met `--build-arg RELEASE=...` |

Met een DSN staat in elk scherm (`/werkplek`, `/mijnoverheid`, `/formulieren`, `/ui`) een knop
Feedback, voor wie is ingelogd. Een zaaksysteem mag via een foutmelding geen zaak lekken.
Daarom gaat alleen dit mee:

| Wat | Wat meegaat | Wat niet |
|---|---|---|
| Fout in de server (`tracing::error!`, panic) | bestand en regel in onze code | de tekst van de fout; die staat in het eigen log |
| Antwoord in de 500-reeks | methode, routepatroon (`/subjects/{subject}`), status | het adres, de vraag en het antwoord |
| Fout in een scherm (`TypeError` en dergelijke) | soort, functie, bestand, regel, naam van het scherm, browser, systeem | de tekst van de fout, het adres van de pagina, wie het was |
| Feedback | wat iemand typt, een e-mailadres als die dat invult, naam van het scherm, versie, browser, systeem, eventueel een foutreferentie | wie is ingelogd, de zaak, een schermafbeelding |

De browser stuurt naar OpenEvents (`POST /fouten`, `POST /feedback`), en alleen de server praat
met Sentry of GlitchTip: die ziet dus geen ip-adres van een gebruiker. Sentry bewaart ook het
adres van de server niet (`infer_ip: never`). GlitchTip kent die instelling niet en bewaart het
adres van de server standaard ingekort. Wie GlitchTip zelf beheert, voorkomt dat door de proxy
ervoor een privéadres te laten doorgeven in `X-Forwarded-For`: dan slaat GlitchTip geen ip-adres
op. De server neemt alleen waarden uit
vaste lijsten aan. In feedback kan iemand toch gegevens van een ander typen: het formulier
vraagt dat niet te doen, en de server weigert tekst met een BSN (elfproef). Namen herkent hij
niet, dus behandel feedback als vertrouwelijk en zet haar niet ongefilterd in een openbaar issue.

Feedback komt binnen als een gewone melding met logger `feedback` en tag `soort: feedback`, elk
bericht apart. De titel is `Feedback (<scherm>)`, zonder wat iemand typte, want de titel staat ook
in een mailmelding; de tekst en het e-mailadres staan in de context `feedback`. Niet als "User Feedback": GlitchTip laat dat alleen zien als het aan een fout
hangt.

Dezelfde fout gaat eens per tien minuten mee, met hooguit 30 fouten en 30 keer feedback in die
tijd. Fouten in `werkplek/app.js` wijzen naar de verkleinde code; er zijn nog geen source maps.

## Inloggen

De werkplek en Mijn Overheid loggen in met OIDC (authorization code met PKCE, een publieke
client): zet `OPENEVENTS_OIDC_ISSUER`, `OPENEVENTS_OIDC_AUDIENCE` en de client id (zie
[aansluiten.md](aansluiten.md)), en zet `OPENEVENTS_DEV_AUTH` uit. De regels in de profielen
lezen claims uit het token: een medewerker heeft `rol` (`medewerker`, `kcc`) en `team`; in
Keycloak zijn dat twee protocol mappers op gebruikersattributen of groepen. De persona's in
de keuzelijst bestaan alleen met `OPENEVENTS_DEV_AUTH`.

## Beveiliging

- Een bijlage bij een formulier (`/bijlagen/{id}`, zoals de foto bij een melding) opent alleen
  voor wie de zaak met die bijlage mag lezen ([autorisatie.md](autorisatie.md#leesrechten-volgen-de-zaak)).
  Zonder token is het antwoord 401. Een browser krijgt een getekende link die vijf minuten
  werkt; wie die link in die tijd doorstuurt, geeft het bestand door.
  Een bijlage draait niets: elk bestand behalve een PDF komt met een sandbox als
  Content-Security-Policy, en geen andere site mag het in een frame tonen.
- Een verwijderd document blijft als bestand staan (de tijdlijn wijst ernaar). Ook na de
  bewaartermijn blijft het bestand nog staan: de opslag wist de resource, niet het bestand.
  Dat opruimen is nog te bouwen (in S3 kan een lifecycle-regel het niet, want die kent de
  zaak niet).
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

## Bestanden en S3

Documenten bij een zaak gaan volgens het File Upload-patroon van het VNG API Lab
(`patterns/file-upload`):

1. `POST /bestanden/upload-sessie` met `bestandsnaam`, `bestandsomvang`, `contentType` en
   eventueel `titel` en `zaak` geeft `fileId`, `uploadUrl`, `verlooptOp` (15 minuten) en
   `bestand` met status `uploadInAfwachting`. Te groot (meer dan 10 MB) is 413, een soort
   bestand dat niet kan 422.
2. De client stuurt het bestand met `PUT` naar `uploadUrl`.
3. `GET /bestanden/{id}` kijkt of het er is: dan `beschikbaar`, met een `downloadUrl` die vijf
   minuten werkt. Een ander formaat dan aangekondigd is `geweigerd` (en weg), te laat is
   `verlopen`. Is de Documenten API ingesteld, dan gaat er nu een kopie heen.

Dat record leest alleen wie het bestand uploadde, en wie het document mag lezen dat ernaar
wijst (`openevents.document`, met `url` = `/bestanden/{id}`). De werkplek opent een document
door eerst het record te halen; de link in de pagina werkt zonder token dus niet.

Waar de bytes staan, kies je met omgevingsvariabelen:

| Variabele | |
|---|---|
| `OPENEVENTS_S3_ENDPOINT` | zoals `https://s3.eu-central-1.amazonaws.com`, of een MinIO |
| `OPENEVENTS_S3_BUCKET` | de bucket; zonder deze twee staan bestanden op de server (`<OPENEVENTS_DATA>/bestanden`) |
| `OPENEVENTS_S3_REGION` | standaard `eu-central-1` |
| `OPENEVENTS_S3_ACCESS_KEY`, `OPENEVENTS_S3_SECRET_KEY` | een sleutel die in de bucket mag lezen, schrijven en wissen |
| `OPENEVENTS_S3_PATH_STYLE` | `true` voor MinIO en de meeste S3-klonen |
| `OPENEVENTS_BESTANDEN_SLEUTEL` | zonder S3: de sleutel voor de eigen getekende urls, als meer servers één map delen |

Met S3 sturen en halen browsers de bytes rechtstreeks bij S3, met een pre-signed url; de server
tekent alleen. De bucket heeft dan CORS nodig voor `PUT` en `GET` vanaf het adres van de
werkplek, met de header `content-type`. Bijlagen bij een formulier (`/bijlagen`) gaan met S3
ook naar de bucket; `GET /bijlagen/{id}` stuurt dan door naar een pre-signed url. Met `Accept: application/json`
geeft het, met en zonder S3, een record met `type` en `downloadUrl`. Zonder S3
tekent de server zijn eigen urls (HMAC), zodat een client dezelfde stappen ziet.

Getest tegen een nagebootste bucket in de e2e-tests (`E2E_S3=1 npm run e2e`), nog niet tegen
AWS of MinIO zelf.

