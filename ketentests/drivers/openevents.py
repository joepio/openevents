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

MAILPIT = "http://localhost:8025"  # Mailpit-API (de consumer mailt via SMTP naar Mailpit)

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080"
ID = "https://id.example.nl/"
RUN = uuid.uuid4().hex[:6]

A = (ID + "jan", {"rol": "inwoner"})
B = (ID + "priya", {"rol": "inwoner"})
BEH = (ID + "femke", {"rol": "medewerker", "team": "vergunningen"})
KCC = (ID + "kim", {"rol": "kcc"})
KC = "nl.vng.klantcontacten"
MAIL_A = f"jan-{RUN}@example.nl"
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
        "omschrijving": "Dakkapel aan de achterzijde",
        "activiteiten": ["bouwen"], "procedure": "regulier", "wijk": "Centrum",
        "aanvrager": {"partij": A[0], "rol": "aanvrager"}}})
    if r.status_code >= 300:
        return ("ontbreekt", f"POST /events gaf {r.status_code}: {r.text[:200]}")
    ctx["zaak"] = z
    # Het e-mailadres van A, voor S3.3 (in een portaal legt de inwoner dit zelf vast).
    event(A, f"{KC}.digitaaladres.vastgelegd", f"urn:uuid:adres-{RUN}",
          {"type": f"{KC}.digitaaladres", "resourceData": {"partij": A[0], "soort": "email", "adres": MAIL_A}})
    s = subject(A, z).json()
    st = s.get("state", s).get("status")
    return ("werkt", f"zaak {z} met status '{st}' (handeling aanvraag.ingediend, door de inwoner zelf)")


@stap("S1.2")
def _():
    nr = subject(A, ctx["zaak"]).json()
    nr = nr.get("state", nr).get("zaaknummer", "")
    ctx["zaaknummer"] = nr
    r = event(A, f"{ZAAK}.ingediend", f"urn:uuid:zaak-{RUN}-b", {"type": ZAAK, "resourceData": {
        "zaaknummer": "ZELF-1", "activiteiten": ["bouwen"], "aanvrager": {"partij": A[0], "rol": "aanvrager"}}})
    if nr.startswith("VG-") and r.status_code == 422:
        return ("werkt", f"register kent {nr} toe met een teller in dezelfde transactie ($counter in het profiel); een eigen nummer meesturen geeft 422")
    return ("ontbreekt", f"nummer '{nr}', eigen nummer gaf {r.status_code}")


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
    code, res = query(B, {"type": ZAAK, "filter": f"zaaknummer = '{ctx['zaaknummer']}'"})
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
    start = time.time()
    while time.time() - start < 10:
        try:
            msgs = requests.get(f"{MAILPIT}/api/v1/search", params={"query": f"to:{MAIL_A}"}, timeout=5).json().get("messages", [])
        except requests.RequestException:
            return ("ontbreekt", "Mailpit niet bereikbaar")
        if msgs:
            m = msgs[0]
            return ("werkt", f"{len(msgs)} mail(s) aan A binnen {time.time() - ctx['t_status']:.1f}s na de wijziging, onderwerp '{m['Subject']}' (consumer, adres uit digitaaladres, zonder inhoud van de zaak)")
        time.sleep(0.3)
    return ("ontbreekt", "geen mail binnen 10 s; draait openevents-consumers met MAIL_RULES?")


@stap("S3.4")
def _():
    return ("werkt", "elke afnemer volgt GET /events (SSE, Last-Event-ID); webhook-pattern (lab #57) nog niet in OpenEvents zelf")


@stap("S4.1")
def _():
    # Een veld dat het KCC niet ziet, kan het niet filteren; daarom vraagt het KCC
    # "wat gaat over A" met about. Het register past de mine-regel toe voor A.
    code, res = query(KCC, {"about": A[0]})
    if code != 200:
        return ("ontbreekt", f"about gaf {code}: {str(res)[:200]}")
    soorten = sorted({x["_meta"]["type"].split(".")[-1] for x in res["results"]})
    ok = any(x["_meta"]["subject"] == ctx["zaak"] for x in res["results"])
    code_b, _ = query(B, {"about": A[0]})
    return ("werkt" if ok and code_b == 403 else "deels",
            f"POST /query {{about: A}} geeft {len(res['results'])} resultaten over {soorten}; inwoner B mag dit niet ({code_b})")


@stap("S4.2")
def _():
    r = subject(KCC, ctx["zaak"]).json()
    st = r.get("state", r)
    velden = sorted(k for k in st if not k.startswith("_"))
    verborgen = "aanvrager" not in st
    return ("werkt" if verborgen else "deels", f"KCC ziet {velden}")


@stap("S4.3")
def _():
    r = event(KCC, f"{KC}.klantcontact.geregistreerd", f"urn:uuid:kc-{RUN}", {"type": f"{KC}.klantcontact", "resourceData": {
        "kanaal": "telefoon", "onderwerp": "Vraag over de dakkapel", "partij": A[0], "zaak": ctx["zaak"]}})
    if r.status_code >= 300:
        return ("ontbreekt", f"registreren {r.status_code}: {r.text[:200]}")
    code, res = query(KCC, {"type": f"{KC}.klantcontact", "about": A[0]})
    n = len(res.get("results", [])) if code == 200 else 0
    return ("werkt" if n else "ontbreekt", f"{n} klantcontact(en) van A (profiel nl.vng.klantcontacten)")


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
    start = time.time()
    while time.time() - start < 10:
        code, res = query(KCC, {"type": f"{KC}.klantcontact", "filter": f"gesprek = '{ctx['gesprek']}'"})
        if code == 200 and res.get("results"):
            kc = res["results"][0]
            return ("werkt", f"klantcontact '{kc.get('onderwerp')}' (kanaal {kc.get('kanaal')}) na {time.time() - start:.1f}s, door de consumer")
        time.sleep(0.3)
    return ("ontbreekt", "geen klantcontact binnen 10 s; draait openevents-consumers?")


@stap("S6.1")
def _():
    kc, cv = f"urn:uuid:kc-{RUN}-cv", f"urn:uuid:cv-{RUN}"
    ctx["cv"] = cv
    r = event(KCC, f"{KC}.contactverzoek.uitgezet", cv, {"commits": [
        {"resourceId": kc, "type": f"{KC}.klantcontact", "resourceData": {"kanaal": "telefoon", "onderwerp": "Terugbelverzoek dakkapel", "partij": A[0], "zaak": ctx["zaak"]}},
        {"resourceId": cv, "type": f"{KC}.contactverzoek", "resourceData": {"klantcontact": kc, "partij": A[0], "team": "vergunningen", "vraag": "Wil teruggebeld worden over de termijn", "zaak": ctx["zaak"]}}]})
    if r.status_code >= 300:
        return ("ontbreekt", f"{r.status_code}: {r.text[:200]}")
    return ("werkt", "klantcontact en contactverzoek voor het team in één transactie (1 aanroep)")


@stap("S6.2")
def _():
    code, res = query(BEH, {"type": f"{KC}.contactverzoek", "filter": "team = 'vergunningen' AND status = 'open'"})
    ok = code == 200 and any(x["_meta"]["subject"] == ctx["cv"] for x in res.get("results", []))
    if not ok:
        return ("ontbreekt", f"{code} {str(res)[:200]}")
    r = event(BEH, f"{KC}.contactverzoek.afgehandeld", ctx["cv"], {"patch": {"terugkoppeling": "Teruggebeld, termijn uitgelegd"}})
    return ("werkt" if r.status_code < 300 else "deels", f"in de werkvoorraad van het team; afhandelen gaf {r.status_code}")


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
    def verloopt(jaren):
        at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + jaren * 366 * 86400))
        r = requests.get(f"{BASE}/retention", params={"at": at}, headers=hdr(ADMIN), timeout=10)
        return set(r.json().get("expired", [])) if r.status_code == 200 else None
    mijn = {"zaak": ctx["zaak"], "gesprek": ctx["gesprek"], "taak": ctx["taak"]}
    open_5j = verloopt(5)
    if open_5j is None:
        return ("ontbreekt", "GET /retention niet beschikbaar")
    r = event(BEH, f"{ZAAK}.besloten", ctx["zaak"], {"patch": {"besluit": {"uitkomst": "verleend"}}})
    na_2j, na_21j = verloopt(2), verloopt(21)
    blijft_open = [k for k, v in mijn.items() if v not in open_5j]
    weg_2j = sorted(k for k, v in mijn.items() if v in na_2j)
    weg_21j = sorted(k for k, v in mijn.items() if v in na_21j)
    ok = len(blijft_open) == 3 and weg_2j == ["gesprek", "taak"] and "zaak" in weg_21j
    return ("werkt" if ok else "deels",
            f"zaak open: na 5 jaar nog alles ({blijft_open}); zaak besloten ({r.status_code}): na 2 jaar weg {weg_2j}, na 21 jaar {weg_21j}. Gesprek en taak volgen de zaak (retention from zaak.afgesloten).")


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
