# Ketenscenario's

Hoeveel van de functionaliteit van een Common Ground-stack kan OpenEvents overnemen? Dat meten we hier op **flows**, niet op API-compatibiliteit: een inwoner doet een aanvraag, ziet zijn zaak, krijgt een melding, de KCC-medewerker ziet het klantbeeld, er is een gesprek, enzovoort.

- [`scenarios.yaml`](scenarios.yaml): 8 scenario's met 25 stappen, los van de techniek (als / doet / dan).
- [`drivers/openevents.py`](drivers/openevents.py): voert de stappen uit op OpenEvents met de voorbeeldprofielen.
- [`drivers/klassiek.py`](drivers/klassiek.py): dezelfde stappen op de klassieke stack (DemoStack `kern`: Open Zaak, Open Klant, Open Notificaties), via de API's die de apps (Open Formulieren, Open Inwoner, KISS) gebruiken. Draait in de tools-container van de DemoStack-testsuite (branch `vng-demostack`).
- [`resultaten/`](resultaten/): de uitkomst per stap, met toelichting.

S7 (taak voor de inwoner) komt overeen met het VNG-klantscenario `SCN-ONTBREKENDE-INFORMATIE-AANLEVEREN` uit mijn-services-documentatie.

```sh
# OpenEvents
OPENEVENTS_DEV_AUTH=true OPENEVENTS_ADMINS=urn:admin OPENEVENTS_PROFILES=examples/profiles cargo run -p openevents-server
python3 ketentests/drivers/openevents.py http://localhost:8080

# klassiek (in een checkout van de DemoStack-testsuite, met stack kern op)
cp ketentests/drivers/klassiek.py <demostack>/ketentests/
docker run --rm --network demogemeente-kern_default --env-file .env -v $PWD:/demogemeente:ro -w /demogemeente \
  --entrypoint python openzaak/open-zaak:1.29.0 ketentests/klassiek.py
```

## Tweede meting: gaten gedicht (7 december 2026)

OpenEvents haalt nu **25 van 25** stappen. Wat erbij kwam:

| Gat | Oplossing | Stappen |
|---|---|---|
| uniek zaaknummer | teller in het profiel: `"zaaknummer": "$counter:VG-{jaar}-{n:6}"`, opgehoogd in dezelfde transactie; de client kan geen eigen nummer meer sturen | S1.2 |
| mail bij een wijziging | consumer `mail` (`crates/openevents-consumers`): adres uit `digitaaladres`, melding zonder inhoud, via SMTP naar Mailpit; mail binnen ongeveer 0,6 s | S3.3 |
| KCC zoekt op persoon | `POST /query {"about": "<persoon>"}`: het register past de `mine`-regel toe voor die persoon, met de lees- en veldregels van de KCC-medewerker; wie het mag, staat per type in een `about`-regel | S4.1 |
| klantcontacten | profiel `nl.vng.klantcontacten` (klantcontact, contactverzoek, digitaal adres) | S4.3 |
| klantcontact bij afsluiten gesprek | consumer `klantcontact`, idempotent; ongeveer 0,3 s na sluiten | S5.6 |
| contactverzoek van KCC naar team | handeling `contactverzoek.uitgezet`: klantcontact en contactverzoek in één transactie; het team handelt af met `contactverzoek.afgehandeld` | S6.1, S6.2 |
| bewaartermijn die de zaak volgt | `retention.from` als lijst met paden door een verwijzing (`zaak.afgesloten`, dan het eigen veld); `GET /retention?at=` laat zien wat er op een moment verloopt | S8.1 |

Om te draaien zijn nu ook Mailpit en de consumers nodig:

```sh
docker run -d -p 1025:1025 -p 8025:8025 axllent/mailpit
OPENEVENTS_URL=http://localhost:8080 MAIL_RULES=examples/consumers/mail.json SMTP_HOST=localhost cargo run -p openevents-consumers
```

Wat nog openstaat en niet in de scenario's zit: crypto-shredding voor backups (S8.2 noemt het), SMTP met TLS voor echte mail, en de modulehost voor zaaktype-logica (welke status na welke). De klassieke kant is nog maar voor een deel gemeten: Open VTB, Open Inwoner en KISS (stacks maykin en dimpact) ontbreken.

## Eerste meting (7 december 2026, ochtend)

| Stap | Klassiek | OpenEvents |
|---|---|---|
| S1.1 inwoner dient aanvraag in, zaak ontstaat | werkt (via systeemclient, 2 aanroepen) | werkt (handeling door de inwoner zelf) |
| S1.2 uniek zaaknummer van het systeem | werkt | **ontbreekt** (geen teller of uniciteit over resources) |
| S2.1 inwoner ziet eigen zaak | werkt | werkt (`mine`, over alle soorten) |
| S2.2 inwoner B ziet de zaak van A niet | deels (API geeft alles aan de portaal-app; portaal filtert) | werkt (leesregel per burger) |
| S3.1 behandelaar zet status | werkt | werkt |
| S3.2 inwoner krijgt de wijziging live | deels (webhook naar een backend, ongeveer 2 tot 4 s; portaal moet zelf duwen of pollen) | werkt (SSE direct naar de browser) |
| S3.3 melding per mail | niet gemeten (Open Inwoner of Open Formulieren, niet in kern) | **ontbreekt** (geen mail-consumer) |
| S3.4 andere afnemers volgen wijzigingen | werkt (Open Notificaties) | werkt (stroom met cursor) |
| S4.1 KCC zoekt inwoner op, klantbeeld | deels (2 API's op BSN, app voegt samen, geen gesprekken) | **ontbreekt** (zoeken op persoon kan niet: het veld is voor KCC afgeschermd) |
| S4.2 KCC ziet beperkte velden | deels (per zaaktype, niet per veld) | werkt (veldregels) |
| S4.3 KCC ziet eerdere klantcontacten | werkt (Open Klant) | **ontbreekt** (geen profiel klantcontacten) |
| S5.1 tot S5.5 gesprek bij de zaak, live, afgeschermd, sluiten | ontbreekt (geen Gesprekken API in de standaardstack) | werkt (alle 5) |
| S5.6 klantcontact bij afsluiten | ontbreekt | **ontbreekt** (reactie, vraagt modulehost of consumer) |
| S6.1 en S6.2 contactverzoek van KCC naar team | werkt (klantcontact, betrokkene, interne taak; 4 aanroepen) | **ontbreekt** (taken-profiel kent geen contactverzoek; KCC mag geen taak maken) |
| S7.1 tot S7.4 taak voor de inwoner | niet gemeten (Open VTB zit in stack maykin) | werkt (alle 4) |
| S8.1 bewaartermijn | deels (archiefactiedatum via zaaktype en resultaat; Open Klant geen termijn) | deels (per soort op een eigen veld; termijn die de zaak volgt kan nog niet) |
| S8.2 alles rond een zaak verwijderen | deels (zaak weg; klantcontact en taak in Open Klant blijven) | werkt (cascade over zaak, gesprek en taak; backups nog niet) |

**Telling** (25 stappen): OpenEvents 17 werkt, 1 deels, 7 ontbreekt. Klassiek 8 werkt, 6 deels, 6 ontbreekt, 5 niet gemeten.

### Wat er voor OpenEvents ontbreekt, en hoe groot dat is

| Gat | Stappen | Soort werk | Schatting |
|---|---|---|---|
| Profiel klantcontacten, en contactverzoek als taak voor een team met een KCC-regel | S4.3, S6.1, S6.2 | alleen profielen | 1 dag |
| KCC zoekt op persoon: een "over persoon X"-query over alle soorten (zoals `mine`, maar voor een ander, met een eigen recht), zonder het veld zelf te tonen | S4.1 | register | 2 tot 3 dagen |
| Uniek nummer of teller over resources heen | S1.2 | register | 2 tot 3 dagen |
| Mail bij een melding; klantcontact bij afsluiten van een gesprek | S3.3, S5.6 | consumers (eerst los, later als module) | 3 tot 5 dagen |
| Bewaartermijn die de zaak volgt; crypto-shredding voor backups | S8.1, S8.2 | register | 1 tot 2 weken |

### Kanttekeningen

- Klassiek is gemeten op de API's, niet in de apps. Wat een app bovenop doet (Open Inwoner filtert op het BSN uit de sessie, KISS voegt het klantbeeld samen, mail via Open Inwoner) telt als "deels" of "niet gemeten". De volgende stap voor een eerlijke vergelijking is stack maykin (Open VTB, Open Inwoner, Open Formulieren) en dimpact (KISS).
- OpenEvents is gemeten met dev-tokens en de voorbeeldprofielen; de "zaak" is een vergunningaanvraag (profiel `nl.vng.vergunningen`), geen ZGW-zaak. Zaaktype-logica (welke statussen in welke volgorde) zit in die profielen alleen als handelingen, niet als regels: dat is de modulehost.
- Waar OpenEvents beter scoort (S2.2, S3.2, S4.2, S5) zit het in autorisatie per burger en per veld, live volgen, en gesprekken. Waar klassiek beter scoort (S1.2, S4.1, S4.3, S6) zit het in volwassen registers met vaste nummers en klantinteracties.
