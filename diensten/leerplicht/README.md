# Schoolverzuim en verlof

Twee klantreizen: een school meldt verzuim en de leerplichtambtenaar gaat in gesprek, en
een ouder vraagt verlof buiten de vakanties. Amsterdam zocht in 2025 een systeem voor
leerplicht ([TenderNed 379960](https://www.tenderned.nl/aankondigingen/overzicht/379960)); de stukken daarvan zijn niet openbaar, dus de
eisen hier komen uit de wet en uit gemeentelijke instructies.

- [blueprint.json](blueprint.json): 10 stappen
- [doelbindingen.json](doelbindingen.json): wie wat ziet, per werkstap
- [juridisch.json](juridisch.json): regels en bronnen, met uitleg per doelgroep
- [PRIVACY.md](PRIVACY.md): gegenereerd privacyoverzicht
- Module: [leerplicht](../../examples/modules/leerplicht/)

Klantreizen als test:

- [Leerplicht: zaak afsluiten zonder maatregel, daarna kan een nieuwe zaak; verlof intrekken](../../examples/modules/leerplicht/tests/afsluiten-en-intrekken.json)
- [Verlof: de directeur beslist tot tien schooldagen per schooljaar, daarna de leerplichtambtenaar; vakantie en andermans kind niet](../../examples/modules/leerplicht/tests/verlof-tien-schooldagen.json)
- [Verzuim: melding vanaf zestien uur, een zaak per leerling, gesprek en hulp voor straf, waarschuwing, nieuw verzuim, Halt, herstel en nazorg](../../examples/modules/leerplicht/tests/verzuim-van-melding-tot-nazorg.json)

## Ontwerpkeuzes

- **De school ziet niet alles.** Afspraken en hulp blijven bij de ambtenaar, ouders en leerling.
- **Volgorde als regel.** Halt of proces-verbaal kan niet zonder gesprek; dat beschermt de leerling.
- **Nieuwe wet klaargezet, niet aangezet.** De wijziging uit Staatsblad 2026, 428 staat in de bronnen tot de datum bekend is.

## Nog niet gedekt

- Schoolvakanties: de telling kent weekenden en feestdagen, geen vakantierooster.
- Vrijstellingen (art. 5), voortijdig schoolverlaten (RMC) en de melding aan de SVB.
- Aanlevering via het verzuimloket van DUO.
- Leesfilters uit de doelbindingen dwingt de engine nog niet af.
- Elke medewerker kan berichten lezen, ook als het dossier zelf dicht is. Daarom staan er geen bedragen of redenen in berichten. De echte oplossing is een leesregel op berichten die de zaak volgt.

## De reis

| Fase | Stap | Bouwblok | Inwoner | Frontstage | Backstage | Ondersteunend | Handeling | Werkstap |
|---|---|---|---|---|---|---|---|---|
| melden | melden | signaleren | Leerling mist lessen | School praat eerst zelf | School meldt vanaf zestien uur in vier weken, of eerder bij zorgen | Meldingen over een leerling komen in een zaak | `gemeld` | school-verzuim |
| onderzoeken | oppakken | overdragen | Ouders en leerling horen dat iemand contact opneemt | Bericht zonder oordeel | Ambtenaar pakt op binnen vijf werkdagen | Wekker | `opgepakt` | leerplicht |
| onderzoeken | gesprek | situatie-verkennen | Vertelt wat er speelt | Uitnodiging; een andere tijd kan | Oorzaak en afspraken vastleggen |  | `uitgenodigd`, `gesprek-gevoerd` | leerplicht |
| helpen | hulp | doorverwijzen | Krijgt hulp als hij dat goedvindt | Toestemming vragen | Verwijzen naar jeugdarts of jeugdhulp |  | `verwezen` | leerplicht |
| optreden | waarschuwen | informeren | Leest een officiële waarschuwing | Brief in het dossier |  |  | `gewaarschuwd` | leerplicht |
| optreden | maatregel | besluiten | Moet naar Halt, of er komt een proces-verbaal | Uitleg wat er gebeurt | Alleen na gesprek, waarschuwing en nieuw verzuim | Halt en Openbaar Ministerie | `maatregel-genomen`, **ontbreekt** | leerplicht |
| nazorg | herstel | afsluiten | Is weer op school |  | School of ambtenaar meldt herstel; vier weken later sluit de zaak | Wekker | `hersteld`, `afgesloten` | school-verzuim |
| verlof | verlof-vragen | aanvragen | Vraagt verlof voor een kind | Formulier met de eigen kinderen |  | BRP; telt schooldagen en eerder verlof | `aangevraagd`, `ingetrokken`, vraag `kinderen` | mijn-zaken |
| verlof | verlof-besluit | besluiten | Hoort of het mag | Besluit met reden | Tot tien schooldagen de directeur, daarboven de ambtenaar |  | `besloten` | school-verlof |
| verlof | bezwaar | rechtsmiddel | Is het niet eens | Uitleg bij het besluit |  |  | **ontbreekt** |  |
