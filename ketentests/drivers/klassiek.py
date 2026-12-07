"""Driver voor de ketenscenario's op de klassieke stack (DemoStack kern).

Draait in de tools-container (binnen het docker-netwerk), met de clients uit seed/lib.py.
Doet wat de apps (Open Formulieren, Open Inwoner, KISS, behandelapp) via de API's zouden doen.
"""
import json
import sys
import time
import uuid

import requests

sys.path.insert(0, "/demogemeente/seed")
from lib import SINK, env, open_klant, open_zaak_beheer, open_zaak_portaal  # noqa: E402

A, B = "999990627", "999997609"
ZRC = "zaken/api/v1"
oz, portaal, ok = open_zaak_beheer(), open_zaak_portaal(), open_klant()
ctx, uit = {}, {}
RUN = uuid.uuid4().hex[:6]


def stap(sid):
    def deco(f):
        try:
            uit[sid] = f()
        except Exception as e:
            uit[sid] = ("fout", f"{type(e).__name__}: {str(e)[-400:]}")
        return f
    return deco


def zaken_van(client, bsn):
    return client.lijst(f"{ZRC}/zaken", rol__betrokkeneIdentificatie__natuurlijkPersoon__inpBsn=bsn)


@stap("S1.1")
def _():
    voorbeeld = next(z for z in zaken_van(oz, A))
    rol_a = next(r for r in oz.lijst(f"{ZRC}/rollen", zaak=voorbeeld["url"]) if r["betrokkeneType"] == "natuurlijk_persoon")
    z = oz.post(f"{ZRC}/zaken", {
        "bronorganisatie": voorbeeld["bronorganisatie"], "verantwoordelijkeOrganisatie": voorbeeld["verantwoordelijkeOrganisatie"],
        "zaaktype": voorbeeld["zaaktype"], "startdatum": time.strftime("%Y-%m-%d"),
        "omschrijving": f"Ketentest {RUN}", "vertrouwelijkheidaanduiding": "openbaar"})
    oz.post(f"{ZRC}/rollen", {"zaak": z["url"], "betrokkeneType": "natuurlijk_persoon", "roltype": rol_a["roltype"],
                              "roltoelichting": "Aanvrager", "betrokkeneIdentificatie": rol_a["betrokkeneIdentificatie"]})
    ctx["zaak"] = z
    return ("werkt", f"zaak {z['identificatie']} met rol initiator; 2 aanroepen door een systeemclient (Open Formulieren), niet door de inwoner zelf")


@stap("S1.2")
def _():
    return ("werkt", f"Open Zaak genereert het nummer: {ctx['zaak']['identificatie']}")


@stap("S2.1")
def _():
    ids = {z["identificatie"] for z in zaken_van(portaal, A)}
    return ("werkt", f"applicatie burgerportaal vindt {len(ids)} zaken van A, inclusief de nieuwe") if ctx["zaak"]["identificatie"] in ids else ("ontbreekt", str(ids))


@stap("S2.2")
def _():
    r = portaal.get(ctx["zaak"]["url"], verwacht=(200, 403, 404))
    return ("deels", "de API geeft de zaak van A aan elke client met de portaal-applicatie (autorisatie per applicatie, niet per burger); het portaal moet zelf filteren op het BSN uit de DigiD-sessie") if r else ("werkt", "geweigerd")


@stap("S3.1")
def _():
    zt = oz.get(ctx["zaak"]["zaaktype"])
    st = sorted(oz.lijst("catalogi/api/v1/statustypen", zaaktype=zt["url"]), key=lambda s: s["volgnummer"])
    ctx["t_status"] = time.time()
    oz.post(f"{ZRC}/statussen", {"zaak": ctx["zaak"]["url"], "statustype": st[0]["url"], "datumStatusGezet": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
    if len(st) > 1:
        time.sleep(1.5)
        oz.post(f"{ZRC}/statussen", {"zaak": ctx["zaak"]["url"], "statustype": st[1]["url"], "datumStatusGezet": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
    z = oz.get(ctx["zaak"]["url"])
    s = oz.get(z["status"])
    return ("werkt", f"status '{s['statustoelichting'] or oz.get(s['statustype'])['omschrijving']}'")


@stap("S3.4")
def _():
    while time.time() - ctx["t_status"] < 60:
        for n in requests.get(f"{SINK}/notificaties", timeout=10).json()["notificaties"]:
            b = n["notificatie"]
            if b.get("hoofdObject") == ctx["zaak"]["url"] and b.get("resource") == "status":
                ctx["t_notif"] = time.time() - ctx["t_status"]
                return ("werkt", f"Open Notificaties levert '{b['kanaal']}/{b['resource']}/{b['actie']}' af na {ctx['t_notif']:.1f}s (webhook, zonder inhoud: de afnemer haalt de status zelf op)")
        time.sleep(0.5)
    return ("ontbreekt", "geen notificatie binnen 60s")


@stap("S3.2")
def _():
    t = ctx.get("t_notif")
    return ("deels", f"geen stroom naar de browser; een portaal moet een eigen backend hebben die de notificatie ontvangt (hier na {t:.1f}s) en zelf naar de inwoner duwt, of pollen" if t else "geen notificatie")


@stap("S3.3")
def _():
    return ("niet gemeten", "mail doet Open Inwoner of Open Formulieren op de notificatie; zit niet in stack kern")


@stap("S4.1")
def _():
    partij = ok.eerste("partijen", partijIdentificator__objectId=A)
    contacten = ok.lijst("klantcontacten", hadBetrokkene__wasPartij__uuid=partij["uuid"]) if partij else []
    zaken = zaken_van(oz, A)
    return ("deels", f"KISS-achtig: 2 API's met het BSN, {len(zaken)} zaken en {len(contacten)} klantcontacten; taken (Open VTB) en gesprekken zitten in andere registers of ontbreken; geen JOIN, de app voegt samen")


@stap("S4.2")
def _():
    return ("deels", "ZGW autoriseert per zaaktype en vertrouwelijkheid, niet per veld: de KCC-applicatie ziet de hele zaak inclusief rollen met BSN; afschermen doet de app")


@stap("S4.3")
def _():
    partij = ok.eerste("partijen", partijIdentificator__objectId=A)
    n = len(ok.lijst("klantcontacten", hadBetrokkene__wasPartij__uuid=partij["uuid"]))
    return ("werkt", f"{n} klantcontacten van A in Open Klant")


for sid in ("S5.1", "S5.2", "S5.3", "S5.4", "S5.5", "S5.6"):
    uit[sid] = ("ontbreekt", "geen Gesprekken API in de standaardstack; bestaat alleen als fork (OneGround/Open Inwoner) in de MijnGesprekken-PoC")


@stap("S6.1")
def _():
    actor = ok.post("actoren", {"naam": f"Team vergunningen {RUN}", "soortActor": "organisatorische_eenheid", "indicatieActief": True,
                                "actoridentificator": {"objectId": f"vergunningen-{RUN}", "codeObjecttype": "afd", "codeRegister": "obj", "codeSoortObjectId": "idf"}})
    partij = ok.eerste("partijen", partijIdentificator__objectId=A)
    kc = ok.post("klantcontacten", {"kanaal": "telefoon", "onderwerp": "Terugbelverzoek dakkapel", "inhoud": "Wil teruggebeld worden",
                                    "indicatieContactGelukt": True, "taal": "nld", "vertrouwelijk": False, "plaatsgevondenOp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
    naam = partij["partijIdentificatie"]["contactnaam"]
    ok.post("betrokkenen", {"hadKlantcontact": {"uuid": kc["uuid"]}, "wasPartij": {"uuid": partij["uuid"]}, "rol": "klant", "initiator": True,
                            "organisatienaam": "", "contactnaam": {k: naam.get(k, "") for k in ("voorletters", "voornaam", "voorvoegselAchternaam", "achternaam")}})
    body = {"nummer": str(int(time.time()))[-9:], "gevraagdeHandeling": "Terugbellen over dakkapel", "aanleidinggevendKlantcontact": {"uuid": kc["uuid"]},
            "toelichting": "", "status": "te_verwerken"}
    try:
        t = ok.post("internetaken", body | {"toegewezenAanActoren": [{"uuid": actor["uuid"]}]})
    except Exception:
        t = ok.post("internetaken", body | {"toegewezenAanActor": {"uuid": actor["uuid"]}})
    ctx["cv"], ctx["actor"] = t, actor
    return ("werkt", "klantcontact + betrokkene + interne taak voor het team in Open Klant (4 aanroepen, zoals KISS doet)")


@stap("S6.2")
def _():
    taken = ok.lijst("internetaken", toegewezenAanActor__uuid=ctx["actor"]["uuid"])
    return ("werkt" if any(t["uuid"] == ctx["cv"]["uuid"] for t in taken) else "deels", f"{len(taken)} interne taken voor het team; de behandelapp moet Open Klant hiervoor apart bevragen (KISS, niet ZAC/GZAC standaard)")


for sid in ("S7.1", "S7.2", "S7.3", "S7.4"):
    uit[sid] = ("niet gemeten", "taken voor de inwoner zitten in Open VTB (stack maykin), niet in kern")


@stap("S8.1")
def _():
    z = oz.get(ctx["zaak"]["url"])
    return ("deels", f"archiefnominatie en archiefactiedatum per zaak vanuit zaaktype en resultaat (nu: {z.get('archiefnominatie')}, {z.get('archiefactiedatum')}); vernietigen loopt via Open Archiefbeheer; klantcontacten in Open Klant hebben geen termijn")


@stap("S8.2")
def _():
    r = requests.delete(ctx["zaak"]["url"], headers=oz.headers_fn(), timeout=60)
    time.sleep(1)
    r2 = requests.get(ctx["zaak"]["url"], headers=oz.headers_fn(), timeout=60)
    weg = f"DELETE {r.status_code}, daarna GET {r2.status_code}"
    kc = ok.get(f"klantcontacten/{ctx['cv']['aanleidinggevendKlantcontact']['uuid']}", verwacht=(200, 404))
    return ("deels", f"zaak in Open Zaak weg: {weg} (met rollen en statussen); klantcontact en interne taak in Open Klant blijven ({'nog aanwezig' if kc else 'weg'}); per register apart wissen")


print(json.dumps(dict(sorted(uit.items())), ensure_ascii=False, indent=1))
