"""Vergelijk twee runs van kiss_replay.py: Open Klant (referentie) en de façade.

    python3 vergelijk.py runs/openklant.json runs/zelf.json

Per aanroep: status, aantal resultaten en de velden (de vorm, niet de waarden).
Velden die KISS leest (zie LEEST) moeten er zijn; andere verschillen staan erbij
ter informatie.
"""
import json
import sys

ref, kand = (json.load(open(p)) for p in sys.argv[1:3])

# Velden die KISS 3.2.0 uit de antwoorden leest (uit src/services/openklant2 en
# src/features/contact): ontbreekt er een, dan merkt de KCC'er dat.
LEEST = {
    "uuid", "url", "nummer", "partijIdentificatie", "contactnaam", "naam", "partijIdentificatoren",
    "partijIdentificator", "objectId", "codeSoortObjectId", "subIdentificatorVan", "_expand",
    "digitaleAdressen", "voorkeursDigitaalAdres", "adres", "soortDigitaalAdres", "isStandaardAdres",
    "omschrijving", "hadKlantcontact", "wasPartij", "verstrektDoorBetrokkene", "leiddeTotInterneTaken",
    "toegewezenAanActoren", "toelichting", "status", "gevraagdeHandeling", "toegewezenOp", "afgehandeldOp",
    "soortActor", "hadBetrokkenActoren", "gingOverOnderwerpobjecten", "onderwerpobjectidentificator",
    "hadBetrokkenen", "kanaal", "onderwerp", "inhoud", "plaatsgevondenOp", "count", "next", "results",
    "rol", "initiator", "organisatienaam", "voorletters", "voornaam", "voorvoegselAchternaam", "achternaam",
}


def velden(v, pad=""):
    out = set()
    if isinstance(v, dict):
        for k, x in v.items():
            p = f"{pad}.{k}" if pad else k
            out.add(p)
            out |= velden(x, p)
    elif isinstance(v, list):
        for x in v[:3]:
            out |= velden(x, pad + "[]")
    return out


def aantal(b):
    return b.get("count") if isinstance(b, dict) and "results" in b else None


rijen, gelijk = [], 0
kstappen = {s["stap"]: s for s in kand["stappen"]}
for r in ref["stappen"]:
    k = kstappen.get(r["stap"])
    if not k:
        rijen.append((r["stap"], "ontbreekt in de façade-run", ""))
        continue
    ok_r, ok_k = 200 <= r["status"] < 300, 200 <= k["status"] < 300
    if not ok_r:
        rijen.append((r["stap"], f"Open Klant {r['status']}, façade {k['status']}",
                      "fout in de referentie, niet vergeleken"))
        continue
    if not ok_k:
        rijen.append((r["stap"], f"façade {k['status']}", json.dumps(k["body"], ensure_ascii=False)[:200]))
        continue
    vr, vk = velden(r["body"]), velden(k["body"])
    mist = sorted(p for p in vr - vk if p.split(".")[-1].strip("[]") in LEEST)
    info = sorted(vr - vk - set(mist))
    extra = sorted(vk - vr)
    status = "gelijk"
    if aantal(r["body"]) != aantal(k["body"]):
        status = f"aantal {aantal(r['body'])} tegen {aantal(k['body'])}"
    if mist:
        status = "mist velden die KISS leest"
    if status == "gelijk":
        gelijk += 1
    rijen.append((r["stap"], status, "; ".join(
        x for x in [("mist: " + ", ".join(mist)) if mist else "",
                    (f"{len(info)} andere velden alleen in Open Klant") if info else "",
                    ("extra: " + ", ".join(extra[:5])) if extra else ""] if x)))

vergeleken = sum(1 for _, s, d in rijen if "niet vergeleken" not in d)
print(f"{gelijk} van {vergeleken} vergeleken aanroepen gelijk voor KISS")
for stap, status, detail in rijen:
    print(f"- {stap}: {status}{' (' + detail + ')' if detail else ''}")
