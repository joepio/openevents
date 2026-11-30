# Gesprekken API op OpenEvents

OpenEvents biedt de MijnGesprekken API uit het lab (`apis/rest/gesprekken/next.yaml`, lab PR #47) aan op `/gesprekken/api/v1`. Het is een dunne laag van ongeveer 700 regels, zonder eigen opslag:

- elke lezing is een `/query` op het profiel `nl.vng.gesprekken`, met `include` en `sort`;
- elke schrijfactie is één handeling van dat profiel (`gesprek.gestart`, `bijdrage.toegevoegd`, `deelname.toegevoegd`, `gesprek.afgesloten`);
- wie wat ziet en mag, volgt uit de regels van het profiel, net als op `/query` en `/events`.

Een gesprek dat via de API ontstaat, staat dus ook gewoon in de stroom, in Mijn Demodam en in de beheer-UI, en omgekeerd.

| Operatie | Wat het doet in het register |
|---|---|
| `GET /gesprekken` | query op gesprekken, nieuwste eerst, met de laatste bijdrage via `include` (terug, `limit: 1`). Filters: `aanleidingZaak`, `gespreksdeelname__partij`, `gespreksdeelname__actor`, `aanvangsmomentGesprek__gte`/`__lte`. Header `Feed-Cursor`. |
| `GET /gesprekken/{uuid}` | het gesprek, met deelnames en bijdragen (oudste eerst) |
| `POST /gesprekken` | `gesprek.gestart`: gesprek, ontvangers en eerste bijdrage in één event |
| `POST /gespreksbijdragen` | `bijdrage.toegevoegd` |
| `POST /gespreksdeelnames` | `deelname.toegevoegd`, met `previousCommit` tegen gelijktijdig schrijven |
| `POST /gesprekken/{uuid}/eindigen` | `gesprek.afgesloten` |

## Vertaling

- **Ids.** Een gesprek of bijdrage met subject `urn:uuid:X` heeft de URL `…/gesprekken/X` of `…/gespreksbijdragen/X`. Andere subjects staan niet in de API.
- **Deelnames** zijn in het profiel een lijst op het gesprek. Elke deelname krijgt een `uuid`: een nieuwe krijgt er een bij het aanmaken; een oudere krijgt er een die is afgeleid van het gesprek en de plek in de lijst. Zo heeft elke deelname een vaste URL.
- **Verzender.** Het register zet de verzender op wie schrijft (het token). De API toont de deelname van die persoon. Een `verzender.gespreksdeelname` in een request moet de eigen deelname zijn.
- **Team** staat niet in het contract maar wel in het profiel: wie bij de gemeente het gesprek behandelt. `POST /gesprekken` neemt `team` over uit de body, anders uit het token.

## Nog niet

- `gelezen`, `redigeren` en deelname `eindigen`. Daar hoort eerst een handeling in het profiel bij.
- De eigen `/events` van het contract, met de eventtypen uit de spec (`gesprek.aangemaakt` enzovoort). De stroom van OpenEvents (`/events`) bevat dezelfde wijzigingen onder de typen van het profiel.
- `nieuweDeelname` bij een vervolgbijdrage. Voeg de deelname eerst toe met `POST /gespreksdeelnames`.
- Het klantcontact bij afsluiten en het automatisch sluiten. Dat worden reacties (zie [modules.md](modules.md)).
