# Index van flows

Gegenereerd door `node diensten/index.mjs`. Niet met de hand aanpassen.

26 flows, 326 stappen, 31 bouwblokken.

## Flows

| Flow | Bron | Stappen | Module in OpenEvents |
|---|---|---|---|
| Grofvuil, afvalpas en milieustraat | eigen blueprint | 9 | `afval` |
| Privacyverzoeken | eigen blueprint | 9 | `avgverzoek` |
| Overlijden, uitvaart en graf | eigen blueprint | 14 | `begraven` |
| Bijstandsuitkering aanvragen en ontvangen | eigen blueprint | 19 | `bijstand` |
| Evenement organiseren | eigen blueprint | 14 | `evenementen` |
| Een kind krijgen | eigen blueprint | 9 | `geboorte` |
| Gehandicaptenparkeerkaart aanvragen | eigen blueprint | 17 | `gpk` |
| Een horecazaak beginnen | eigen blueprint | 14 | `horeca` |
| Inburgeren | eigen blueprint | 15 | `inburgering` |
| Hulp voor een kind of jongere | eigen blueprint | 15 | `jeugdhulp` |
| Klacht over de gemeente | eigen blueprint | 13 | `klachten` |
| Kwijtschelding gemeentelijke belastingen aanvragen | eigen blueprint | 15 | `kwijtschelding` |
| Vervoer naar school | eigen blueprint | 13 | `leerlingenvervoer` |
| Schoolverzuim en verlof | eigen blueprint | 10 | `leerplicht` |
| Inkomenstoeslag en bijzondere bijstand | eigen blueprint | 10 | `minima` |
| Schade door de gemeente | eigen blueprint | 12 | `schade` |
| Hulp bij schulden | eigen blueprint | 16 | `schuldhulp` |
| Subsidie aanvragen voor een activiteit (boven 50.000 euro) | eigen blueprint | 23 | `subsidie` |
| Trouwen of partnerschap regelen | eigen blueprint | 12 | `burgerlijkestand` |
| Voorrang op een woning | eigen blueprint | 12 | `urgentie` |
| Vroegsignalering van schulden | eigen blueprint | 7 | `vroegsignalering` |
| WOZ-waarde en gemeentelijke belastingen | eigen blueprint | 10 | `woz` |
| Generieke klantroute (basis) | [VNG: Klantroutes dienstverlening voor gemeenten](https://vng.nl/artikelen/generieke-klantroutes) | 19 | geen |
| A. Melding openbare ruimte: gevaarlijk gat in het wegdek | [VNG: Klantroutes dienstverlening voor gemeenten](https://vng.nl/artikelen/generieke-klantroutes) | 6 | `openbareruimte` |
| B. Aanvraag parkeervergunning | [VNG: Klantroutes dienstverlening voor gemeenten](https://vng.nl/artikelen/generieke-klantroutes) | 6 | `parkeren` |
| C. Aanvraag (financiële) gezinsondersteuning | [VNG: Klantroutes dienstverlening voor gemeenten](https://vng.nl/artikelen/generieke-klantroutes) | 7 | geen |

## Bouwblokken: hoe vaak, en kan OpenEvents het al?

| Bouwblok | In flows | Stappen | OpenEvents |
|---|---|---|---|
| Aanvragen (`aanvragen`) | 21 | 28 | Een handeling van de module met een invoerschema; het formulier en de knop komen uit GET /handelingen. |
| Besluiten (`besluiten`) | 20 | 32 | Handeling die een besluit-resource maakt; één module beslist. |
| Status volgen (`status-volgen`) | 20 | 21 | Lezen via OpenEvents (MijnOverheid, KCC) met de doelbinding van die werkstap. |
| Bezwaar of beroep (`rechtsmiddel`) | 16 | 16 | Module bezwaar (Awb); administratief beroep heeft nog geen module. |
| Beoordelen (`beoordelen`) | 15 | 18 | Taak in de werkvoorraad die naar de besluit-handeling wijst; de module rekent. |
| Informeren (`informeren`) | 12 | 16 | openevents.bericht vanuit reageer(). |
| Situatie en hulpvraag verkennen (`situatie-verkennen`) | 11 | 13 | Handelingen gesprek-gepland en onderzoek-afgerond, zoals in de wmo-module. |
| Product of voorziening leveren (`leveren`) | 11 | 13 | Resource die het product beschrijft (vergunning, toewijzing, document), zichtbaar in MijnProducten. |
| Oriënteren (`orienteren`) | 11 | 12 | Een vraag van de module (POST /modules/{id}/vragen/{naam}): dezelfde regels als het besluit, zonder iets op te slaan. |
| Afbouwen, nazorg en afsluiten (`afsluiten`) | 10 | 14 | Status en taken afsluiten, eventueel een wekker voor nazorg. |
| Aanvullen (`aanvullen`) | 10 | 12 | Handeling aanvulling-gevraagd, taak voor de inwoner, wekker op de hersteltermijn. |
| Overdragen aan ander team (`overdragen`) | 9 | 11 | Bericht of taak voor een team, of een handeling waarop een andere module reageert. |
| Evalueren en feedback (`evalueren`) | 9 | 11 | Handeling beoordeeld (cijfer), zoals in openbareruimte. |
| Betalen (`betalen`) | 9 | 10 | Module betaling: nl.vng.betalingen.betaling.gevraagd en voldaan. |
| Uitbetalen (`uitbetalen`) | 7 | 8 | Gedeelde module uitbetaling: betaalopdracht en taak voor financiën; de dienst reageert op uitgevoerd. |
| Doorverwijzen (`doorverwijzen`) | 7 | 7 | Overdragen met bericht of taak aan een team of partner; nog geen aparte handeling. |
| Afspraak maken (`afspraak`) | 6 | 7 | Een veld in de handeling en een eigen handeling om te verzetten; een wekker voor de herinnering. Een agendakoppeling ontbreekt nog. |
| Signaal of aanleiding (`signaleren`) | 6 | 7 | Een event van buiten (BRP-mutatie, signaal van een partner) of een handeling van de inwoner; een module kan erop reageren met een bericht of taak. |
| Verlopen en verlengen (`verlengen`) | 6 | 7 | Wekker voor de einddatum plus een handeling verlengd (parkeren, wmo-herindicatie). |
| Ontvangst bevestigen (`ontvangst-bevestigen`) | 6 | 6 | openevents.bericht vanuit reageer(). |
| Termijn bewaken (`termijn-bewaken`) | 6 | 6 | openevents.wekker en wekker(). |
| Intrekken of stoppen (`intrekken`) | 6 | 6 | Handeling die termijnen en taken opruimt. |
| Gebruik en verplichtingen (`verplichtingen`) | 6 | 6 | **nog niet**: Nog geen bouwblok; controle als taak, handhaving als eigen module. |
| Gegevens ophalen (`gegevens-ophalen`) | 5 | 8 | stand()/query() op basisregistraties, of een handeling van een externe partij met een eigen rol (zoals het Inlichtingenbureau). |
| Toetsen door anderen (`toetsen`) | 5 | 7 | Gedeelde module toetsen: een toets per team, elk team ziet alleen de eigen; de dienst reageert als alle toetsen klaar zijn. |
| Wijziging melden (`wijzigen`) | 5 | 6 | Twee handelingen van de dienst: melden en beoordelen. |
| Plan of traject opstellen (`plan-maken`) | 5 | 5 | **nog niet**: Nog geen bouwblok; een plan als eigen resource met doelen, zoals een persoonlijk plan in wmo. |
| Ondersteuning uitvoeren (`ondersteunen`) | 4 | 5 | Toewijzing met gestart en gestopt, zoals in de wmo-module. |
| Contact leggen (`contact`) | 4 | 4 | Klantcontact (profiel klantcontacten) en gesprek (Gesprekken API). |
| Verantwoorden (`verantwoorden`) | 3 | 3 | Een handeling met bijlagen; een wekker op de datum van de activiteit voor de herinnering en de termijn. |
| Vaststellen (`vaststellen`) | 1 | 1 | Een handeling; het verschil gaat via uitbetaling of betaling. |
