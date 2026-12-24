# E2e-flows per domein

Een flow is een hele zaak, van de inwoner tot de laatste brief, door de echte schermen. Elke
persoon heeft een eigen browser: de inwoner in `/mijnoverheid`, de medewerker in `/werkplek`.

```sh
cd werkplek
npm ci
npx playwright install chromium   # of CHROMIUM=/pad/naar/chromium
npm run e2e
```

Nodig: Node 24, Rust met het doel `wasm32-wasip1`, en Python 3.12 of nieuwer (`python3.13`, `python3.12` of `python3`). De eerste keer
maakt de test een Python-omgeving in `werkplek/renderer/.venv`; met `E2E_PYTHON` kiest u een
eigen. Eén flow: `npm run e2e -- -g "deels gegrond"`.

## Wat echt is en wat niet

| Onderdeel | In de test |
|---|---|
| OpenEvents, modules, profielen, schermen | echt, per test een leeg register op vrije poorten |
| Brieven (DOCX en PDF) | de echte renderer; de test leest de tekst uit de PDF |
| BRP | de fictieve BRP uit deze repository, met verzonnen personen |
| Documentopslag en verzending | een klein vervangend programma (`e2e/omgeving.mjs`), dat alleen verstuurt wat eerst is opgeslagen |
| Inloggen | ontwikkeltokens, geen DigiD of OpenID Connect |

Na elke test geldt: geen fout in een browser, en geen BSN in een JSON-antwoord aan een browser.

## Bezwaar (`e2e/bezwaar.spec.mjs`)

1. **Deels gegrond.** Jan vergeet zijn gronden en vult ze aan. Bram plant de hoorzitting, maakt
   een sjabloon, haalt de ontvanger uit de BRP en past de uitnodiging aan. De verzenddienst
   valt even uit. Na het horen beslist Bram per grond, met een nieuw besluit, en schrijft de
   beslisbrief met een tweede sjabloon. Jan downloadt beide brieven.
2. **Ongegrond.** Jan ziet af van horen, Bram verdaagt een keer. Er is geen uitnodiging.
3. **Niet-ontvankelijk.** Te laat ingediend en geen gronden.
4. **Vernietigd door de rechter.** Een tweede beslissing met een eigen brief; de eerste blijft.
5. **Overleden indiener.** De BRP meldt het, en een brief op naam wordt geweigerd.
6. **Geen toegang.** Een andere inwoner, een ander team en het KCC.

7. **Te laat.** De klok gaat voorbij de beslistermijn (`POST /modules/wekkers?nu=`), Jan leest
   het bericht, stelt in gebreke, en na de beslissing volgt de dwangsombeschikking.
8. **Deadline verschuiven.** Bram zet de deadline van de taak later, met een reden die op de
   taak en in de tijdlijn blijft staan. Een ander team mag dat niet.

De adviescommissie en een gemachtigde ontbreken nog.

## Nieuw starten (`e2e/nieuw.spec.mjs`)

Kim van het KCC zoekt het formulier voor een melding, opent het op zijn eigen adres en start de
zaak. De beheerder ziet alle handelingen; die zonder invoerschema hebben geen formulier.

## Zaken (`e2e/zaken.spec.mjs`)

Een lijst voor alles: beginnen bij het eigen werk, oppakken, filteren, meerdere tegelijk, live
bijwerken, en een zaak die af is.

## Kaart (`e2e/kaart.spec.mjs`)

Meldingen op de kaart, van een groep naar een zaak en terug, en wat er staat als PDOK niet
antwoordt. PDOK is nagemaakt: geen flow hangt af van internet.

## Feedback (`e2e/feedback.spec.mjs`)

Feedback vanuit elk scherm en een fout in de pagina, tegen een nagemaakte Sentry. De test leest
wat er echt naar buiten gaat: geen naam, geen zaak en geen adres van de pagina.

## Een domein toevoegen

Maak `e2e/<domein>.spec.mjs` en gebruik `e2e/hulp.mjs`:

- `wie('Bram', '/werkplek')` geeft iemand een eigen browser;
- `doe('Hoorzitting plannen', {Wanneer: …})` vult een formulier in op de tekst van de labels;
- `download(knop)` en `pdfTekst(bytes)` lezen een brief;
- `omgeving.dienst.verzonden` is wat er echt de deur uit ging.

Schrijf stappen in gewoon Nederlands, zoek op wat iemand op het scherm leest, en controleer
het resultaat bij de ontvanger. Brieven bestaan nu alleen voor bezwaar.
