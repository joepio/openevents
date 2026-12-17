# Diensten: blueprint, handelingen, doelbindingen en code bij elkaar

Een dienst is wat een inwoner van de gemeente afneemt: kwijtschelding aanvragen,
een geboorte aangeven, een melding doen. Per dienst staat hier in één map hoe de
klantreis loopt (de service blueprint) en hoe die in OpenEvents is gebouwd. Zo
blijven vier dingen die nu in verschillende documenten en systemen zitten aan
elkaar vast:

| Wat | Waar | Vraag die het beantwoordt |
|---|---|---|
| **Blueprint** | `diensten/<dienst>/blueprint.json` | Wat doet en ziet de inwoner, wat gebeurt er achter de schermen, per stap? |
| **Bouwblokken** | [`bouwblokken.json`](bouwblokken.json) | Welk herbruikbaar blok is deze stap (aanvragen, aanvullen, besluiten, betalen)? |
| **Handelingen en gedrag** | `examples/modules/<module>/` (profiel, `module.js`) | Wie mag welke stap zetten, en wat gebeurt er dan? |
| **Doelbindingen** | `diensten/<dienst>/doelbindingen.json` | Wie ziet wat, in welke werkstap, en waarom? Formaat uit [ADR-0009](../docs/adr/0009-doelbindingen.md). |
| **Klantreis als test** | `examples/modules/<module>/tests/*.json` | Werkt de reis van begin tot eind, met termijnen? |

De module staat voorlopig nog bij de andere modules in `examples/modules`, zodat de
modulehost en de scenariotests haar zonder aanpassing laden. Een stap in de blueprint
noemt de handelingen en de werkstap; de werkstap wijst naar precies één doelbinding
(het strikte model uit ADR-0009).

## Flows van anderen indexeren

Klantroutes en blueprints van anderen (VNG, gemeenten) gaan als JSON in
[`bronnen/`](bronnen/): per route de stappen met fase, bouwblok en tekst, plus de
bron (URL, datum, en wat er onzeker is aan de overname). Ze hoeven nog geen module te
hebben. `node diensten/index.mjs` zet alle flows naast elkaar in [INDEX.md](INDEX.md):
welke bouwblokken steeds terugkomen en welke OpenEvents nog niet kan.

Nu in `bronnen/`: de vier VNG-klantroutes (generiek, melding openbare ruimte,
parkeervergunning, gezinsondersteuning). Nog op te halen: de 15 service blueprints
Participatiewet (Miro-bord van VNG) en de blueprints uit de SBP-trajecten.

## Privacy: classificatie en overzicht

Velden in een profielschema krijgen `x-persoonsgegeven` met een categorie uit
[`gegevenscategorieen.json`](gegevenscategorieen.json) (identificerend, financieel,
gezondheid, ...), en `x-vrijeTekst` als het een open veld is. `controle.mjs` geeft
een **fout** als een doelbinding een bijzonder persoonsgegeven (AVG art. 9) toont
zonder een grondslag van het type `art9`, en een **let op** bij vrije tekst met
bijzondere gegevens, een art. 9-uitzondering die nog niet vaststaat, of een type
zonder bewaartermijn.

`node diensten/privacy.mjs` schrijft per dienst een `PRIVACY.md`: welke gegevens
in welke categorie en hoe lang, wie welke handeling mag doen en wat erin mag, wie
in welke werkstap welk veld ziet en waarom, een matrix veld per werkstap, en wat er
nog open staat. Dat is het deel van een privacytoets dat nu met proza en
verwijzingen naar procesbeschrijvingen wordt beantwoord.

## Juridische context, ook voor een LLM

Per dienst staat in `juridisch.json` wat de regels zijn: per regel de tekst, de
bronnen (wetten.overheid.nl, lokale regelgeving, met datum van controle of
"te verifiëren"), bij welke stappen en handelingen hij hoort, eventuele parameters
(termijnen, bedragen) en een uitleg per doelgroep: inwoner, KCC, behandelaar,
keuringsarts. `controle.mjs` controleert de verwijzingen en meldt beslis- en
termijnstappen zonder regel.

`node diensten/context.mjs <dienst> <werkstap> [zaak.json]` maakt daaruit de
context voor een LLM die iemand in die werkstap helpt: de rol, de stappen van de
dienst, de regels met uitleg voor die doelgroep en bron, de handelingen in die
werkstap en de zaak. **De zaak gaat door dezelfde doelbinding als voor een mens in
die rol**: een LLM die het KCC helpt, ziet de toelichting en de keuringsuitslag niet,
omdat het KCC die niet ziet. Voorbeeld:

```sh
node diensten/context.mjs gpk statuscontact diensten/gpk/voorbeelden/zaak.json
node diensten/context.mjs gpk gpk-behandelen diensten/gpk/voorbeelden/zaak.json
```

Nog niet: de context via de API aanbieden (bijvoorbeeld `GET /diensten/{id}/context?werkstap=`
met het token van de gebruiker), en loggen dat een LLM gegevens las, per doel.

## Controleren

```sh
node diensten/controle.mjs                      # alle diensten
node diensten/controle.mjs --tabel kwijtschelding   # blueprint als tabel
node diensten/privacy.mjs                       # PRIVACY.md per dienst
node diensten/index.mjs                         # INDEX.md over alle flows
SCENARIO=kwijtschelding cargo test -p openevents-server --test scenarios
```

De controle geeft een **fout** bij een onbekend bouwblok, een handeling of vraag die
niet bestaat, een werkstap zonder (of met twee) doelbindingen, of een doelbinding die
meer velden geeft dan het profiel. Ze geeft een **let op** bij wat het profiel ruimer
toestaat dan de doelbinding, handelingen zonder stap of zonder test, en stappen die
nog niet gebouwd zijn.

## Status

- De **bouwblokken** zijn een voorlopige lijst van ons. Zodra we de serviceblokken van
  VNG (Joeri Diederen) en de procesbouwblokken van Rotterdam hebben, mappen we die
  hierop of vervangen we de lijst.
- De **blueprints** zijn eigen aannames, nog niet vergeleken met de service blueprints
  uit de VNG-trajecten (die zijn niet openbaar).
- De **doelbindingen** worden nog niet door de engine afgedwongen: het profiel bepaalt
  nu wat iemand ziet. De controle laat zien waar het profiel ruimer is. Zie
  [doelbindingenregister](../docs/doelbindingenregister.md).
- Bijzonder in de doelbindingen hier: ze dekken twee typen (verzoek en besluit) en
  verwijzen voor het schema naar het profiel (`schemaFrom`) in plaats van het te kopiëren.

## Diensten

| Dienst | Module | Stappen |
|---|---|---|
| [Kwijtschelding gemeentelijke belastingen](kwijtschelding/) | `kwijtschelding` | 15, waarvan 1 nog niet gebouwd (administratief beroep) |
| [Gehandicaptenparkeerkaart](gpk/) | `gpk` | 17, waarvan enkele nog niet gebouwd (bezwaar koppelen) |
| [Subsidie voor een activiteit](subsidie/) | `subsidie`, met gedeeld `toetsen`, `uitbetaling`, `betaling` | 23, waarvan 4 met een ontbrekende koppeling (Handelsregister, vergadersysteem, beschikking, bezwaar) |

## Bekijken in de app

In de werkplek staat onder **Diensten** (`/werkplek#diensten`) per dienst de flow: fasen en stappen als swimlanes (klant, frontstage, backstage, ondersteunend), met daaronder de handelingen uit het profiel, de werkstap (doelbinding) en de regels uit `juridisch.json`. Een stap aanklikken toont het bouwblok, wie de handeling mag doen, welke velden de doelbinding toont en de uitleg van de regels per doelgroep. De server leest de bestanden uit deze map (`GET /diensten`, `GET /diensten/{id}`, map instelbaar met `OPENEVENTS_DIENSTEN`). Test: `werkplek/e2e/diensten.spec.mjs`.
