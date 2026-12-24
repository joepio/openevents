# Trouwen of partnerschap regelen

Melding door twee mensen, controle, een datum met locatie en trouwambtenaar, en de
voltrekking. Noordwijk ([TenderNed 358740](https://www.tenderned.nl/aankondigingen/overzicht/358740)) en Vlaardingen ([TenderNed
341211](https://www.tenderned.nl/aankondigingen/overzicht/341211)) vragen dit in hun uitvragen voor burgerzaken: beide partners tekenen
digitaal, en locaties en trouwambtenaren zijn eigen tabellen.

- [blueprint.json](blueprint.json): 12 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [burgerlijkestand](../../examples/modules/burgerlijkestand/)

Klantreizen als test:

- [Trouwen: twee handtekeningen, controle, veertien dagen, geen dubbele boeking, getuigen, leges, voltrekking werkt de BRP bij](../../examples/modules/burgerlijkestand/tests/trouwen-op-het-stadhuis.json)
- [Een melding verloopt na een jaar; ontheffing van de wachttijd; een partnerschap omzetten kent geen wachttijd; annuleren](../../examples/modules/burgerlijkestand/tests/verlopen-ontheffing-omzetting.json)

## Ontwerpkeuzes

- **Termijnen lopen pas als beiden tekenden.** Een partner kan een ander niet alleen aanmelden.
- **Boeken in dezelfde transactie als controleren.** Een locatie of ambtenaar kan niet dubbel bezet raken.
- **Nogmaals toetsen op de dag zelf.** De BRP kan sinds de melding zijn veranderd.

## Nog niet gedekt

- Stuiting, de akte zelf en erkenning van een buitenlands huwelijk.
- Verwantschap tussen broers en zussen (de demo-BRP kent alleen kinderen).
- Terugbetalen van leges na annuleren gaat met de hand.
- De melding geldt bij de gemeente waar men trouwt; doorsturen naar een andere gemeente ontbreekt.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| plannen | tijden | orienteren | Kijkt welke data vrij zijn | Vrije tijden met tarief |  | Agenda van locaties en trouwambtenaren | vraag `tijden` | mijn-zaken |
| melden | melden | aanvragen | Meldt het huwelijk | Formulier; BRP-controle direct |  | BRP | `gemeld` | mijn-zaken |
| melden | meetekenen | aanvragen | Partner tekent zelf | Taak voor de partner |  | Pas nu lopen de termijnen | `meegetekend` | mijn-zaken |
| controleren | controleren | beoordelen | Stuurt zo nodig stukken | Lijst van stukken | Ambtenaar controleert |  | `stukken-gevraagd`, `stukken-aangeleverd`, `gecontroleerd` | burgerzaken |
| controleren | ontheffing | termijn-bewaken | Kan niet twee weken wachten |  | Beslissing van het Openbaar Ministerie vastleggen |  | `ontheffing-vastgelegd` | burgerzaken |
| plannen | plannen | afspraak | Kiest datum, plek en ambtenaar | Bevestiging |  | Geen dubbele boekingen | `gepland` | mijn-zaken |
| plannen | getuigen | aanvullen | Geeft twee tot vier getuigen op | Taak met datum |  |  | `getuigen-opgegeven` | mijn-zaken |
| plannen | leges | betalen | Betaalt | Betaaltaak |  | Gedeelde module betaling | `gevraagd` | mijn-zaken |
| trouwen | voltrekken | leveren | Zegt ja | Ceremonie | Trouwambtenaar legt vast | BRP wordt bijgewerkt (demo) | `voltrokken` | ceremonie |
| melden | stoppen | intrekken | Ziet ervan af, of wacht te lang | Bericht |  | Wekker na een jaar | `geannuleerd`, `verlopen` | mijn-zaken |
| plannen | beheer | leveren |  |  | Burgerzaken beheert locaties en trouwambtenaren |  | `vastgelegd`, `vastgelegd` | burgerzaken |
| controleren | status | status-volgen | Belt over de voortgang | KCC ziet status en datum |  |  |  | statuscontact |
