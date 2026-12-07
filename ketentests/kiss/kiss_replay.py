"""De Klantinteracties-aanroepen van KISS 3.2.0, in de volgorde waarin KISS ze doet.

Nagebouwd uit de broncode van KISS (src/services/openklant2/service.ts en
Kiss.Bff/Extern/Klantinteracties): klant zoeken en aanmaken, contactmoment met
betrokkene en zaak, contactverzoek aan een afdeling, klantbeeld en zoeken op e-mail.

    python3 kiss_replay.py <basis tot en met /api/v1> <token> <uitvoer.json>

Draai het tegen Open Klant en tegen de façade van OpenEvents en vergelijk met
vergelijk.py. Elke run gebruikt een nieuw BSN, zodat runs elkaar niet raken.
"""
import json
import random
import sys
import time
import uuid

import requests

BASE, TOKEN, OUT = sys.argv[1].rstrip("/"), sys.argv[2], sys.argv[3]
H = {"Authorization": f"Token {TOKEN}", "Accept": "application/json"}
stappen = []


def call(naam, method, path, body=None, **params):
    url = path if path.startswith("http") else f"{BASE}/{path}"
    r = requests.request(method, url, headers=H, json=body, params=params or None, timeout=30)
    try:
        data = r.json()
    except ValueError:
        data = r.text[:300]
    stappen.append({"stap": naam, "method": method, "path": path.replace(BASE, ""), "params": params,
                    "status": r.status_code, "body": data})
    return data if r.ok else None


def ref(x):
    return {"uuid": x["uuid"], "url": x["url"]} if x else None


def geldig_bsn():
    """Een willekeurig BSN dat de elfproef haalt (Open Klant controleert dat)."""
    while True:
        d = [random.randint(0, 9) for _ in range(8)]
        rest = sum(c * w for c, w in zip(d, range(9, 1, -1))) % 11
        if rest < 10 and d[0] != 0:
            return "".join(map(str, d)) + str(rest)


bsn = geldig_bsn()
email = f"test-{bsn}@example.org"
zaak = str(uuid.uuid4())

# 1. Klant zoeken op BSN (geen), aanmaken met identificator, opnieuw zoeken
zoek = dict(expand="digitaleAdressen", soortPartij="persoon",
            partijIdentificator__codeSoortObjectId="bsn", partijIdentificator__objectId=bsn)
call("klant zoeken op bsn (leeg)", "GET", "partijen", **zoek)
partij = call("partij aanmaken", "POST", "partijen", {
    "digitaleAdressen": [], "betrokkenen": [], "categorieRelaties": [], "voorkeursDigitaalAdres": None,
    "vertegenwoordigden": [], "rekeningnummers": [], "partijIdentificatoren": [], "voorkeursRekeningnummer": None,
    "indicatieGeheimhouding": False, "indicatieActief": True,
    "partijIdentificatie": {"contactnaam": None}, "soortPartij": "persoon"})
call("partij-identificator aanmaken", "POST", "partij-identificatoren", {
    "identificeerdePartij": ref(partij),
    "partijIdentificator": {"codeObjecttype": "natuurlijk_persoon", "codeSoortObjectId": "bsn",
                            "objectId": bsn, "codeRegister": "brp"}})
call("klant zoeken op bsn (gevonden)", "GET", "partijen", **zoek)
call("klant ophalen", "GET", f"partijen/{partij['uuid']}", expand="digitaleAdressen")

# 2. Contactmoment opslaan (de BFF: actor zoeken of maken, klantcontact, koppelen)
mdw = dict(actoridentificatorObjectId="kcc-test@demogemeente.local", actoridentificatorCodeRegister="msei",
           actoridentificatorCodeSoortObjectId="email", actoridentificatorCodeObjecttype="mdw")
gevonden = call("medewerker-actor zoeken", "GET", "actoren", **mdw)
if gevonden and gevonden.get("results"):
    actor = gevonden["results"][0]
else:
    actor = call("medewerker-actor aanmaken", "POST", "actoren", {
        "naam": "Kim KCC", "soortActor": "medewerker", "indicatieActief": True,
        "actoridentificator": {"objectId": "kcc-test@demogemeente.local", "codeObjecttype": "mdw",
                               "codeRegister": "msei", "codeSoortObjectId": "email"}})
kc = call("klantcontact aanmaken", "POST", "klantcontacten", {
    "kanaal": "telefoon", "onderwerp": "Vraag over de aanvraag (wanneer besluit)",
    "inhoud": "Inwoner belt over de status.", "indicatieContactGelukt": True, "taal": "nld",
    "vertrouwelijk": False, "plaatsgevondenOp": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())})
call("actor aan klantcontact koppelen", "POST", "actorklantcontacten",
     {"actor": {"uuid": actor["uuid"]}, "klantcontact": {"uuid": kc["uuid"]}})
bet = call("betrokkene aanmaken", "POST", "betrokkenen", {
    "wasPartij": {"uuid": partij["uuid"]}, "hadKlantcontact": {"uuid": kc["uuid"]}, "rol": "klant",
    "initiator": True, "organisatienaam": "",
    "contactnaam": {"voorletters": "J", "voornaam": "Jan", "voorvoegselAchternaam": "", "achternaam": "Test"}})
call("zaak aan klantcontact koppelen", "POST", "onderwerpobjecten", {
    "klantcontact": {"uuid": kc["uuid"]}, "wasKlantcontact": None,
    "onderwerpobjectidentificator": {"objectId": zaak, "codeObjecttype": "zgw-Zaak",
                                     "codeRegister": "openzaak", "codeSoortObjectId": "uuid"}})
call("digitaal adres van betrokkene", "POST", "digitaleadressen", {
    "verstrektDoorBetrokkene": {"uuid": bet["uuid"]}, "verstrektDoorPartij": None, "adres": email,
    "soortDigitaalAdres": "email", "omschrijving": "onbekend"})

# 3. Contactverzoek aan een afdeling
afd = dict(actoridentificatorObjectId="vergunningen", actoridentificatorCodeRegister="obj",
           actoridentificatorCodeSoortObjectId="idf", actoridentificatorCodeObjecttype="afd")
gevonden = call("afdeling-actor zoeken", "GET", "actoren", **afd)
if gevonden and gevonden.get("results"):
    afdeling = gevonden["results"][0]
else:
    afdeling = call("afdeling-actor aanmaken", "POST", "actoren", {
        "naam": "Vergunningen", "soortActor": "organisatorische_eenheid", "indicatieActief": True,
        "actoridentificator": {"objectId": "vergunningen", "codeObjecttype": "afd",
                               "codeRegister": "obj", "codeSoortObjectId": "idf"}})
call("interne taak (contactverzoek)", "POST", "internetaken", {
    "nummer": "", "gevraagdeHandeling": "Contact opnemen met betrokkene",
    "aanleidinggevendKlantcontact": {"uuid": kc["uuid"]}, "toegewezenAanActoren": [{"uuid": afdeling["uuid"]}],
    "toelichting": "Graag terugbellen over de aanvraag", "status": "te_verwerken"})

# 4. Klantbeeld: contactmomenten en contactverzoeken van de klant
call("betrokkenen van de klant", "GET", "betrokkenen", wasPartij__url=partij["url"], pageSize="100")
uitgebreid = "leiddeTotInterneTaken,gingOverOnderwerpobjecten,hadBetrokkenen,hadBetrokkenen.digitaleAdressen"
detail = call("klantcontact met alles erbij", "GET", f"klantcontacten/{kc['uuid']}", expand=uitgebreid)
taken = (detail or {}).get("_expand", {}).get("leiddeTotInterneTaken") or [{}]
for a in taken[0].get("toegewezenAanActoren", []):
    call("actor van de interne taak", "GET", f"actoren/{a['uuid']}")
call("klantcontacten van de klant", "GET", "klantcontacten", hadBetrokkene__wasPartij__url=partij["url"],
     expand=uitgebreid)
call("klantcontacten bij de zaak", "GET", "klantcontacten",
     onderwerpobject__onderwerpobjectidentificatorObjectId=zaak, expand="gingOverOnderwerpobjecten")
call("contactverzoeken zoeken op e-mail", "GET", "digitaleadressen", adres=email, page="1",
     expand="verstrektDoorBetrokkene,verstrektDoorBetrokkene.hadKlantcontact,"
            "verstrektDoorBetrokkene.hadKlantcontact.leiddeTotInterneTaken")
call("identificator zoeken (kvk, leeg)", "GET", "partij-identificatoren",
     partijIdentificatorCodeSoortObjectId="kvk_nummer", partijIdentificatorObjectId="9" + bsn[:7])

json.dump({"base": BASE, "bsn": bsn, "stappen": stappen}, open(OUT, "w"), indent=1, ensure_ascii=False)
ok = sum(1 for s in stappen if 200 <= s["status"] < 300)
print(f"{ok}/{len(stappen)} aanroepen gelukt tegen {BASE}")
for s in stappen:
    if not 200 <= s["status"] < 300:
        print(f"  {s['status']} {s['stap']}: {json.dumps(s['body'], ensure_ascii=False)[:300]}")
