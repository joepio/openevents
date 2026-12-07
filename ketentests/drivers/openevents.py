"""Driver voor de ketenscenario's op OpenEvents.

Draait tegen een OpenEvents met OPENEVENTS_DEV_AUTH=true, OPENEVENTS_ADMINS=urn:admin en
de voorbeeldprofielen. Elke stap geeft (uitkomst, toelichting): werkt, deels of ontbreekt.

    python3 ketentests/drivers/openevents.py http://localhost:8080
"""

import json
import sys
import threading
import time
import uuid
from urllib.parse import quote

import requests

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080"
ID = "https://id.example.nl/"
RUN = uuid.uuid4().hex[:6]

A = (ID + "jan", {"rol": "inwoner"})
B = (ID + "priya", {"rol": "inwoner"})
BEH = (ID + "femke", {"rol": "medewerker", "team": "vergunningen"})
KCC = (ID + "kim", {"rol": "kcc"})
SYS = ("urn:omgevingsloket", {"rol": "systeem"})
ADMIN = ("urn:admin", {})

ZAAK = "nl.vng.vergunningen.aanvraag"
TAAK = "nl.vng.taken.taak"
GESPREK = "nl.vng.gesprekken.gesprek"
BIJDRAGE = "nl.vng.gesprekken.bijdrage"


def hdr(who):
    actor, claims = who
    tok = "dev:" + actor + "".join(f"|{k}={v}" for k, v in claims.items())
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


def event(who, typ, subject, data):
    ev = {"specversion": "1.0", "id": uuid.uuid4().hex, "source": "urn:ketentest",
          "type": typ, "subject": subject, "data": data}
    return requests.post(f"{BASE}/events", headers=hdr(who), data=json.dumps(ev), timeout=10)


def query(who, body):
    r = requests.post(f"{BASE}/query", headers=hdr(who), data=json.dumps(body), timeout=10)
    return r.status_code, (r.json() if r.headers.get("content-type", "").startswith("application/json") else r.text)


def subject(who, s):
    return requests.get(f"{BASE}/subjects/{quote(s, safe='')}", headers=hdr(who), timeout=10)


class Volger:
    """Volgt de stroom (SSE) als een bepaalde persoon en onthoudt de events."""

    def __init__(self, who):
        self.events, self.stop = [], False
        head = requests.get(f"{BASE}/events?format=json&limit=1&after=999999999", headers=hdr(who), timeout=10).json()["head"]
        h = hdr(who) | {"Accept": "text/event-stream", "Last-Event-ID": head}
        self.r = requests.get(f"{BASE}/events", headers=h, stream=True, timeout=30)
        threading.Thread(target=self._lees, daemon=True).start()

    def _lees(self):
        try:
            for line in self.r.iter_lines(decode_unicode=True):
                if self.stop:
                    return
                if line and line.startswith("data:"):
                    self.events.append((time.time(), json.loads(line[5:])))
        except Exception:
            pass

    def wacht(self, pred, t=3):
        start = time.time()
        while time.time() - start < t:
            for ts, e in self.events:
                if pred(e):
                    return ts
            time.sleep(0.05)
        return None


ctx = {}
uitkomst = {}


def stap(sid):
    def deco(f):
        def run():
            try:
                uitkomst[sid] = f()
            except Exception as e:  # een fout in de driver is geen uitkomst van de stack
                uitkomst[sid] = ("fout", f"{type(e).__name__}: {e}")
        run.sid = sid
        stappen.append(run)
        return f
    return deco


stappen = []


@stap("S1.1")
def _():
    z = f"urn:uuid:zaak-{RUN}"
    r = event(A, f"{ZAAK}.ingediend", z, {"type": ZAAK, "resourceData": {
        "zaaknummer": f"OLO-{RUN}", "omschrijving": "Dakkapel aan de achterzijde",
        "activiteiten": ["bouwen"], "procedure": "regulier", "wijk": "Centrum",
        "aanvrager": {"partij": A[0], "rol": "aanvrager"}}})
    if r.status_code >= 300:
        return ("ontbreekt", f"POST /events gaf {r.status_code}: {r.text[:200]}")
    ctx["zaak"] = z
    s = subject(A, z).json()
    st = s.get("state", s).get("status")
    return ("werkt", f"zaak {z} met status '{st}' (handeling aanvraag.ingediend, door de inwoner zelf)")


@stap("S1.2")
def _():
    return ("ontbreekt", "zaaknummer komt van de client; uniek nummer of teller over resources heen bestaat niet (geen uniciteitsindex). Een module of het register moet dit doen.")


@stap("S2.1")
def _():
    code, res = query(A, {"mine": True})
    hits = [x for x in res.get("results", []) if x.get("_meta", {}).get("subject") == ctx["zaak"]] if code == 200 else []
    if hits:
        return ("werkt", f"POST /query {{mine: true}} geeft {len(res['results'])} resultaten over alle soorten, met de zaak erbij")
    code, res = query(A, {"type": ZAAK, "filter": f"aanvrager.partij = '{A[0]}'"})
    ok = code == 200 and any(x.get("_meta", {}).get("subject") == ctx["zaak"] for x in res.get("results", []))
    return ("deels" if ok else "ontbreekt",
            "zaak alleen te vinden met een filter per soort: het profiel vergunningen heeft geen mine-regel" if ok else f"{code} {str(res)[:200]}")


@stap("S2.2")
def _():
    code, res = query(B, {"type": ZAAK, "filter": f"zaaknummer = 'OLO-{RUN}'"})
    gevonden = code == 200 and len(res.get("results", [])) > 0
    r = subject(B, ctx["zaak"])
    if not gevonden and r.status_code in (403, 404):
        return ("werkt", f"query 0 resultaten, GET subject {r.status_code}")
    return ("ontbreekt", f"B vindt de zaak: query {len(res.get('results', []))}, subject {r.status_code}")


@stap("S3.1")
def _():
    ctx["volger_a"] = Volger(A)
    ctx["t_status"] = time.time()
    r = event(BEH, f"{ZAAK}.ontvankelijk_verklaard", ctx["zaak"], {"patch": {"behandelaar": BEH[0], "uiterlijkeBeslisdatum": "2027-02-01"}})
    if r.status_code >= 300:
        return ("ontbreekt", f"{r.status_code}: {r.text[:200]}")
    st = subject(BEH, ctx["zaak"]).json()
    st = st.get("state", st).get("status")
    return ("werkt" if st == "in behandeling" else "deels", f"status nu '{st}'")


@stap("S3.2")
def _():
    ts = ctx["volger_a"].wacht(lambda e: e.get("subject") == ctx["zaak"] and e.get("type", "").endswith("ontvankelijk_verklaard"))
    if ts:
        return ("werkt", f"SSE-event bij inwoner na {ts - ctx['t_status']:.2f}s")
    return ("ontbreekt", "geen event op de stroom van de inwoner binnen 3s")


@stap("S3.3")
def _():
    return ("ontbreekt", "geen mail-consumer; een consumer die de stroom volgt en mailt (via Mailpit op DemoStack) is nog niet gebouwd")


@stap("S3.4")
def _():
    return ("werkt", "elke afnemer volgt GET /events (SSE, Last-Event-ID); webhook-pattern (lab #57) nog niet in OpenEvents zelf")


@stap("S4.1")
def _():
    soorten = {}
    for typ, veld in [(ZAAK, "aanvrager.partij"), (TAAK, "voor.partij"), (GESPREK, "gespreksdeelnames.partij")]:
        code, res = query(KCC, {"type": typ, "filter": f"{veld} = '{A[0]}'"})
        soorten[typ.split(".")[-1]] = len(res.get("results", [])) if code == 200 else f"{code} {res.get('title', '') if isinstance(res, dict) else ''}"
    geweigerd = [k for k, v in soorten.items() if not isinstance(v, int)]
    if geweigerd:
        return ("ontbreekt", f"KCC mag niet zoeken op de persoon in {geweigerd}: het veld is voor KCC afgeschermd (veldregel), en wat je niet mag zien kun je niet filteren. Ook een 'over persoon X'-query over alle soorten ontbreekt. {soorten}")
    return ("deels", f"per soort een query nodig, met kennis van het veld ({soorten}); een 'over persoon X'-query over alle soorten ontbreekt")


@stap("S4.2")
def _():
    r = subject(KCC, ctx["zaak"]).json()
    st = r.get("state", r)
    velden = sorted(k for k in st if not k.startswith("_"))
    verborgen = "aanvrager" not in st
    return ("werkt" if verborgen else "deels", f"KCC ziet {velden}")


@stap("S4.3")
def _():
    return ("ontbreekt", "geen profiel voor klantcontacten; Open Klant blijft de bron, of er komt een profiel klantinteracties")


@stap("S5.1")
def _():
    g, b = f"urn:uuid:gesprek-{RUN}", f"urn:uuid:bijdrage-{RUN}-1"
    ctx["gesprek"] = g
    data = {"commits": [
        {"resourceId": g, "type": GESPREK, "resourceData": {
            "gespreksonderwerp": "Wanneer hoor ik iets?", "team": "vergunningen", "aanleidingZaak": ctx["zaak"],
            "gespreksdeelnames": [{"type": "partij", "partij": A[0], "naam": "Jan"}]}},
        {"resourceId": b, "type": BIJDRAGE, "resourceData": {"gesprek": g, "tekstGespreksBijdrage": "Hoe lang duurt het nog?"}}]}
    r = event(A, f"{GESPREK}.gestart", g, data)
    if r.status_code >= 300:
        return ("ontbreekt", f"{r.status_code}: {r.text[:300]}")
    return ("werkt", "gesprek met aanleidingZaak en eerste bijdrage in één transactie")


@stap("S5.2")
def _():
    code, res = query(BEH, {"type": GESPREK, "filter": "momentEindeGesprek IS NULL AND team = 'vergunningen'",
                            "include": [{"type": BIJDRAGE, "via": "gesprek", "limit": 1, "as": "laatste"}]})
    in_werkvoorraad = code == 200 and any(x["_meta"]["subject"] == ctx["gesprek"] for x in res.get("results", []))
    ctx["volger_a2"] = Volger(A)
    ctx["t_antwoord"] = time.time()
    r = event(BEH, f"{BIJDRAGE}.toegevoegd", f"urn:uuid:bijdrage-{RUN}-2",
              {"type": BIJDRAGE, "resourceData": {"gesprek": ctx["gesprek"], "tekstGespreksBijdrage": "Binnen twee weken."}})
    ok = in_werkvoorraad and r.status_code < 300
    return ("werkt" if ok else "deels", f"werkvoorraad-query met laatste bijdrage via include: {in_werkvoorraad}; antwoord {r.status_code}")


@stap("S5.3")
def _():
    ts = ctx["volger_a2"].wacht(lambda e: e.get("subject") == f"urn:uuid:bijdrage-{RUN}-2")
    return ("werkt", f"antwoord bij de inwoner na {ts - ctx['t_antwoord']:.2f}s") if ts else ("ontbreekt", "geen event binnen 3s")


@stap("S5.4")
def _():
    r = subject(B, ctx["gesprek"])
    code, res = query(B, {"type": BIJDRAGE, "filter": f"gesprek = '{ctx['gesprek']}'"})
    n = len(res.get("results", [])) if code == 200 else 0
    return ("werkt", f"subject {r.status_code}, bijdragen 0") if r.status_code in (403, 404) and n == 0 else ("ontbreekt", f"subject {r.status_code}, {n} bijdragen zichtbaar")


@stap("S5.5")
def _():
    r = event(A, f"{GESPREK}.afgesloten", ctx["gesprek"], {"patch": {"afsluitreden": "Vraag beantwoord"}})
    if r.status_code >= 300:
        return ("ontbreekt", f"afsluiten {r.status_code}: {r.text[:200]}")
    r2 = event(A, f"{BIJDRAGE}.toegevoegd", f"urn:uuid:bijdrage-{RUN}-3",
               {"type": BIJDRAGE, "resourceData": {"gesprek": ctx["gesprek"], "tekstGespreksBijdrage": "Nog iets"}})
    return ("werkt", f"gesloten; nieuwe bijdrage daarna geeft {r2.status_code}") if r2.status_code in (403, 409, 422) else ("deels", f"na sluiten kon er nog een bijdrage bij ({r2.status_code})")


@stap("S5.6")
def _():
    return ("ontbreekt", "klantcontact bij afsluiten is een reactie: vraagt de modulehost (of een losse consumer) en een plek voor klantcontacten")


@stap("S6.1")
def _():
    t = f"urn:uuid:contactverzoek-{RUN}"
    ctx["cv"] = t
    r = event(KCC, f"{TAAK}.aangemaakt", t, {"type": TAAK, "resourceData": {
        "titel": "Terugbelverzoek: vraag over dakkapel", "zaak": ctx["zaak"], "team": "vergunningen"}})
    if r.status_code < 300:
        return ("werkt", "contactverzoek als taak voor het team")
    return ("ontbreekt", f"KCC mag geen taak aanmaken voor een ander team ({r.status_code}); profiel taken kent geen contactverzoek en geen kcc-regel")


@stap("S6.2")
def _():
    if "cv" not in ctx or uitkomst.get("S6.1", ("",))[0] != "werkt":
        return ("ontbreekt", "volgt uit S6.1")
    code, res = query(BEH, {"type": TAAK, "filter": "team = 'vergunningen' AND status = 'open'"})
    ok = any(x["_meta"]["subject"] == ctx["cv"] for x in res.get("results", []))
    return ("werkt" if ok else "ontbreekt", f"{len(res.get('results', []))} open taken voor het team")


@stap("S7.1")
def _():
    t = f"urn:uuid:taak-{RUN}"
    ctx["taak"] = t
    r = event(BEH, f"{TAAK}.aangemaakt", t, {"type": TAAK, "resourceData": {
        "titel": "Lever de constructietekening aan", "zaak": ctx["zaak"], "team": "vergunningen",
        "voor": {"partij": A[0]}, "deadline": "2027-01-15"}})
    return ("werkt", "taak voor inwoner bij de zaak") if r.status_code < 300 else ("ontbreekt", f"{r.status_code}: {r.text[:200]}")


@stap("S7.2")
def _():
    code, res = query(A, {"mine": True})
    ok = code == 200 and any(x["_meta"]["subject"] == ctx["taak"] for x in res.get("results", []))
    return ("werkt" if ok else "ontbreekt", "taak in het mine-overzicht" if ok else f"{code}")


@stap("S7.4")
def _():
    r = event(B, f"{TAAK}.afgerond", ctx["taak"], {"patch": {}})
    return ("werkt", f"geweigerd met {r.status_code}") if r.status_code in (403, 404) else ("ontbreekt", f"B kon afronden ({r.status_code})")


@stap("S7.3")
def _():
    r = event(A, f"{TAAK}.afgerond", ctx["taak"], {"patch": {}})
    if r.status_code >= 300:
        return ("ontbreekt", f"{r.status_code}: {r.text[:200]}")
    st = subject(BEH, ctx["taak"]).json()
    st = st.get("state", st)
    return ("werkt", f"status '{st.get('status')}', afgerond door {st.get('afgerond', {}).get('door')}")


@stap("S8.1")
def _():
    prof = requests.get(f"{BASE}/profiles", headers=hdr(ADMIN), timeout=10).json()
    met = []
    for p in prof.get("profiles", []):
        full = requests.get(f"{BASE}/profiles/{p['id']}", headers=hdr(ADMIN), timeout=10).json()
        for t, v in full.get("types", {}).items():
            if v.get("retention"):
                met.append(t.split(".")[-1])
    return ("deels", f"bewaartermijn per soort op een eigen veld ({', '.join(met) or 'geen'}); termijn die de zaak volgt kan nog niet")


@stap("S8.2")
def _():
    r = requests.delete(f"{BASE}/subjects/{quote(ctx['zaak'], safe='')}?cascade=true", headers=hdr(ADMIN), timeout=10)
    if r.status_code >= 300:
        return ("ontbreekt", f"{r.status_code}: {r.text[:200]}")
    deleted = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
    weg = [s for s in (ctx["zaak"], ctx["gesprek"], ctx["taak"]) if subject(ADMIN, s).status_code == 404 and s in json.dumps(deleted)]
    tl = requests.get(f"{BASE}/subjects/{quote(ctx['zaak'], safe='')}/events", headers=hdr(ADMIN), timeout=10)
    return ("werkt" if len(weg) == 3 else "deels",
            f"{len(weg)}/3 weg (zaak, gesprek, taak); tijdlijn {tl.status_code}; backups bevatten het nog (geen crypto-shredding)")


if __name__ == "__main__":
    for s in stappen:
        s()
    print(json.dumps(uitkomst, indent=1, ensure_ascii=False))
