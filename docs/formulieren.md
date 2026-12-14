# Formulieren API op OpenEvents

OpenEvents biedt de Formulieren API uit het VNG API Lab (`apis/rest/formulieren/next.yaml`, branch `formulieren-opzet`, lab issue #70) aan op `/formulieren/api/v1`, met een invulpagina op `/formulieren`. Het doel is de lab-spec in een draaiende app te proberen. Het lab blijft de standaard; dit is één implementatie.

## Hoe het past

| Lab | OpenEvents |
| --- | --- |
| Formulierdefinitie | een blok `formulier` bij een handeling in het profiel (`id`, `versie`, `titel`, `toelichting`, `weergaven`) |
| gegevensschema | de `input` van die handeling, ongewijzigd. Wat de module checkt en wat het formulier vraagt, is één schema |
| Weergave | letterlijk het lab-formaat, in het profiel naast de handeling |
| Inzending (concept) | een resource van type `openevents.inzending` (basisprofiel), alleen zichtbaar voor de invuller |
| Indienen | de handeling zelf, met de antwoorden als data. De module beslist; een weigering komt terug als 422 |
| `context`, `taak` | de zaak waarop de handeling gaat en de taak die de module erbij open had staan |
| `resultaat` | de zaak (urn) die de handeling maakte of wijzigde |

Eén extra veld zit niet in het lab: `onderwerp` in het profielblok. `nieuw` maakt bij indienen een nieuwe zaak, `context` vraagt een bestaande zaak (`context.urn` verplicht). De lijst `/formulieren` geeft ook `handeling` mee, zodat een app een taak met een formulier kan verbinden.

Voorbeeld: `examples/modules/wmo/profiel.json`, met `wmo-melding` (drie stappen, een stap Vervoer met `tonenAls`, mantelzorger-vragen bij "Ja", if/then in het gegevensschema) en `wmo-persoonlijk-plan` (bij een zaak; rondt de taak van de inwoner af).

## Endpoints

- `GET /formulieren`, `GET /formulieren/{id}?versie=`: openbaar.
- `POST /inzendingen`: concept, of meteen `status: ingediend`.
- `GET /inzendingen?status=&context=&formulier=`: alleen eigen inzendingen.
- `GET /inzendingen/{uuid}`, `PATCH /inzendingen/{uuid}`: merge patch op `antwoorden`; `status: ingediend` dient in. Ingediend is definitief (409). Andermans inzending is 404.

Fouten zijn problem+json met `invalidParams`; `name` is het pad van het gegeven met punten (`vervoer.hulpmiddel`). Een ontbrekend verplicht gegeven wijst naar dat gegeven zelf, met `code: required`.

## De invulpagina

`/formulieren` (inloggen als op `/mijnoverheid`, of een inwoner-persona in dev-modus) toont: wat de gemeente vraagt (open taken met een formulier), concepten, formulieren om te starten en wat al is ingediend. Het invullen volgt alleen de definitie: stappen, vragen, `tonenAls` (een kleine JSON Schema-check van ongeveer 25 regels), `keuzeLabels`, herhaalde vragen, verplicht-markering uit `required` en actieve if/then. Elke stap bewaart het concept. Bij indienen worden verborgen antwoorden gewist en komen fouten bij de vraag te staan, op de stap waar ze horen.

Test: `cargo test -p openevents-server --test formulieren` en `e2e/formulieren.cjs` (Playwright).

## Bevindingen voor het lab

Wat werkte zonder iets te verzinnen:

1. **Gegevensschema als bron.** De `input` van een bestaande handeling was direct een bruikbaar gegevensschema, if/then inbegrepen. De scheiding schema en weergave hield stand: de weergave hoefde niets over validatie te weten.
2. **`tonenAls` als stukje JSON Schema** was klein te bouwen en genoeg voor alle gevallen in de Wmo-melding.
3. **`keuzeLabels`** houdt waarden stabiel en labels leesbaar.

Wat de spec nog moet zeggen:

1. **Wie wist verborgen gegevens?** De spec zegt dat verborgen gegevens niet worden ingediend, maar de server kent de gebruikte weergave niet. Hier doet de client het. Voorstel: dat expliciet bij de client leggen, en de server alleen laten valideren.
2. **Dubbele voorwaarden.** "Vervoer is verplicht als vervoer is aangevinkt" staat in het gegevensschema (if/then) en nog eens als `tonenAls` in de weergave. Dat kan uit elkaar gaan lopen. Een check in de conformancetest zou helpen: elk gegeven dat via if/then verplicht wordt, moet in die situatie zichtbaar zijn.
3. **Foutnamen.** JSON Schema-validators melden een ontbrekend gegeven bij de ouder (`""` met "vervoer is required"). Voorstel: `invalidParams.name` is altijd het gegeven dat het betreft, en een vaste lijst `code`s (`required`, `type`, `enum`, `minLength`, ...) zodat de renderer zelf een Nederlandse tekst kiest.
4. **Verplicht tonen** vraagt dat de renderer if/then op de huidige antwoorden evalueert. Dat is te doen, maar de spec kan het noemen.
5. **Formulier bij een zaak.** Sommige formulieren horen bij een bestaande zaak (persoonlijk plan, aanvullende gegevens). De definitie kan dat nu niet zeggen; hier is `onderwerp: context` een eigen uitbreiding. Voorstel: een veld in de definitie dat `context` verplicht maakt.
6. **Verschillende invullers.** De Wmo-melding heeft een gegeven `namens` dat alleen het KCC invult. Hier is het uit het gegevensschema voor inwoners gehaald. Als een weergave `kcc` andere gegevens vraagt dan `inwoner`, is dan het gegevensschema per weergave anders, of is het een tweede formulier?
7. **Versies en concepten.** Wat gebeurt met een concept als er een nieuwe versie van het formulier komt? Hier is er steeds één versie.
8. **Bijlagen** (invoer `bestand`) zijn nog niet gebouwd: OpenEvents heeft geen documentopslag. Volgens de lab-keuze wordt dat een verwijzing naar de Documenten API.
