# Vroegsignalering van schulden

Verhuurder, energiebedrijf, waterbedrijf en zorgverzekeraar melden een achterstand. De
gemeente bundelt signalen per inwoner, kiest een contactvorm en biedt hulp aan. Het
afwegingskader komt uit bijlage 12 van de uitvraag van Almere ([TenderNed 422408](https://www.tenderned.nl/aankondigingen/overzicht/422408)).

- [blueprint.json](blueprint.json): 7 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [vroegsignalering](../../examples/modules/vroegsignalering/)

Klantreizen als test:

- [Signalen bundelen, contactvorm uit het afwegingskader (Almere), aanbod geaccepteerd en door naar schuldhulp; bekende klant niet dubbel; 28 dagen geen contact](../../examples/modules/vroegsignalering/tests/van-signaal-naar-schuldhulp.json)

## Ontwerpkeuzes

- **Bundelen, niet stapelen.** Meer signalen over dezelfde inwoner worden een melding met een nieuwe contactvorm.
- **Bekende klant.** Loopt er al schuldhulp, dan gaat het signaal daarheen (eis E148 van Gouda).
- **Dezelfde regels, eerst proberen.** De vraag `route` geeft het advies zonder iets op te slaan.

## Nog niet gedekt

- Aanlevering in bulk en matching op BSN met de landelijke standaard.
- Maandcijfers voor de landelijke monitor.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.
- Elke medewerker kan berichten lezen, ook als het dossier zelf dicht is. Daarom staan er geen bedragen of redenen in berichten. De echte oplossing is een leesregel op berichten die de zaak volgt.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| signaleren | signaal | signaleren | Heeft een betaalachterstand | Kreeg eerst een herinnering, een gesprek en een tip van de schuldeiser | Partner meldt pas als de eigen inspanning is gedaan | Module bundelt signalen per inwoner | `ontvangen` | signaal-melden |
| signaleren | route | beoordelen |  |  | Contactvorm volgt uit bedrag, maanden, dreiging, leeftijd en herhaling | Afwegingskader als vraag van de module | vraag `route` | vroegsignalering |
| contact | contact | contact | Krijgt bezoek, een telefoontje, een sms, e-mail of kaart | Aanbod van hulp, geen oordeel | Team legt elke poging vast; bij dreiging binnen drie werkdagen | Werkvoorraad en wekkers | `contact-geprobeerd` | vroegsignalering |
| contact | onterecht | afsluiten | De achterstand klopt niet | Hoort dat de melding stopt | Team sluit de melding als onterecht |  | `onterecht` | vroegsignalering |
| hulp | ja | doorverwijzen | Neemt het aanbod aan | Knop in MijnOverheid of via het gesprek | Aanmelding bij schuldhulp start vanzelf | Module schuldhulp | `hulp-geaccepteerd`, `aangemeld` | mijn-zaken |
| hulp | nee | afsluiten | Wil geen hulp | Hoort dat hulp later ook kan |  |  | `hulp-afgewezen` | mijn-zaken |
| afronden | sluiten | afsluiten |  |  | Zonder contact sluit de melding na 28 dagen | Wekker; partner krijgt alleen de afgesproken terugkoppeling | `afgesloten` | vroegsignalering |
