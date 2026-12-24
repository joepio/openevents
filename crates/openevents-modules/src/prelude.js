// De standaardbibliotheek van OpenEvents-modules. De host zet dit voor de code van
// elke module, met MODULE (het id van de module) erboven. Alles is gewone JavaScript;
// een module mag het negeren en zelf commits maken.
//
//   tijd      dagen, weken, maanden, werkdagen (met Nederlandse feestdagen), leesbaar
//   commits   maak, wijzig, verwijder
//   wekkers   wekkers.zet, wekkers.verzet, wekkers.annuleer
//   berichten bericht (als commit) en verstuur (als handeling, voor reageer en wekker)
//   taken     taak.open, taak.klaar, taak.vervalt
//   lezen     stand(subject) en query(type, filter, opties): met de rechten van de module
//   antwoord  weiger(reden), klaar(commits, extra)

const DAG_MS = 86400000;

// ---------- tijd ----------

const tijd = {
  dagen: (iso, n) => new Date(new Date(iso).getTime() + n * DAG_MS).toISOString(),
  weken: (iso, n) => tijd.dagen(iso, 7 * n),
  maanden: (iso, n) => {
    const d = new Date(iso);
    const dag = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + n);
    const laatste = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(dag, laatste));
    return d.toISOString();
  },
  jaren: (iso, n) => tijd.maanden(iso, 12 * n),
  datum: (iso) => iso.slice(0, 10),
  // Einde van de dag (23:59:59 UTC) van een datum of moment.
  eindeDag: (iso) => iso.slice(0, 10) + "T23:59:59.000Z",
  // Hele dagen van a naar b (b later is positief).
  verschilDagen: (a, b) => Math.round((new Date(tijd.datum(b)).getTime() - new Date(tijd.datum(a)).getTime()) / DAG_MS),
  // Leeftijd in hele jaren op een moment.
  leeftijd: (geboren, op) => Number(op.slice(0, 4)) - Number(geboren.slice(0, 4)) - (op.slice(5, 10) < geboren.slice(5, 10) ? 1 : 0),
  leesbaar: (iso) => {
    const d = new Date(iso);
    const m = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus",
      "september", "oktober", "november", "december"];
    return `${d.getUTCDate()} ${m[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  },
  // Nederlandse feestdagen in een jaar (Algemene termijnenwet): nieuwjaar, Pasen,
  // Koningsdag, Hemelvaart, Pinksteren, Kerst; Bevrijdingsdag eens per vijf jaar.
  feestdagen: (jaar) => {
    const a = jaar % 19, b = Math.floor(jaar / 100), c = jaar % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const maand = Math.floor((h + l - 7 * m + 114) / 31), dag = ((h + l - 7 * m + 114) % 31) + 1;
    const pasen = Date.UTC(jaar, maand - 1, dag);
    const rel = (n) => new Date(pasen + n * DAG_MS).toISOString().slice(0, 10);
    let koning = new Date(Date.UTC(jaar, 3, 27));
    if (koning.getUTCDay() === 0) koning = new Date(Date.UTC(jaar, 3, 26));
    const lijst = [`${jaar}-01-01`, rel(-2), rel(0), rel(1), koning.toISOString().slice(0, 10),
      rel(39), rel(49), rel(50), `${jaar}-12-25`, `${jaar}-12-26`];
    if (jaar % 5 === 0) lijst.push(`${jaar}-05-05`);
    return lijst;
  },
  isWerkdag: (iso) => {
    const d = new Date(iso);
    const w = d.getUTCDay();
    return w !== 0 && w !== 6 && !tijd.feestdagen(d.getUTCFullYear()).includes(iso.slice(0, 10));
  },
  // n werkdagen later (of eerder, met een negatief n).
  werkdagen: (iso, n) => {
    let d = iso;
    const stap = n < 0 ? -1 : 1;
    let over = Math.abs(n);
    while (over > 0) {
      d = tijd.dagen(d, stap);
      if (tijd.isWerkdag(d)) over--;
    }
    return d;
  },
  // Algemene termijnenwet art. 1: een termijn die eindigt op een zaterdag, zondag of
  // feestdag loopt door tot de eerstvolgende werkdag.
  termijn: (iso) => {
    let d = iso;
    while (!tijd.isWerkdag(d)) d = tijd.dagen(d, 1);
    return d;
  },
};

const euro = (cent) => "€ " + (cent / 100).toFixed(2).replace(".", ",");

// ---------- commits ----------

const maak = (id, type, data) => ({ resourceId: id, type, resourceData: data });
const wijzig = (id, patch) => ({ resourceId: id, patch });
const verwijder = (id) => ({ resourceId: id, deleted: true });

// ---------- wekkers ----------
// Een wekker is een resource van type openevents.wekker met id {zaak}/wekker/{naam}.
// De host laat hem afgaan en roept dan wekker(i) aan met i.wekker en de stand van de zaak.

const wekkers = {
  id: (zaak, naam) => `${zaak}/wekker/${naam}`,
  // Zet de wekker; bestaat hij al (een eerdere ronde), dan wordt hij opnieuw gepland.
  zet: (zaak, naam, op, gegevens) => {
    const id = wekkers.id(zaak, naam);
    const data = { module: MODULE, zaak, naam, op, status: "gepland", ...(gegevens ? { gegevens } : {}) };
    return bestaat(id) ? wijzig(id, { ...data, afgegaanOp: null }) : maak(id, "openevents.wekker", data);
  },
  verzet: (zaak, naam, op) => wijzig(wekkers.id(zaak, naam), { op, status: "gepland" }),
  // Annuleren van een wekker die er niet is, doet niets (null; klaar() laat het weg).
  annuleer: (zaak, naam) => (bestaat(wekkers.id(zaak, naam)) ? wijzig(wekkers.id(zaak, naam), { status: "geannuleerd" }) : null),
};

// ---------- berichten ----------

const bericht = (zaak, soort, aan, onderwerp, tekst, nu) => maak(`${zaak}/bericht/${soort}`, "openevents.bericht",
  { aan, zaak, module: MODULE, soort, onderwerp, tekst, verstuurd: nu });

// Als handeling, voor reageer en wekker.
const verstuur = (zaak, soort, aan, onderwerp, tekst, nu) => ({
  type: "openevents.bericht.verstuurd", subject: `${zaak}/bericht/${soort}`,
  data: { commits: [bericht(zaak, soort, aan, onderwerp, tekst, nu)] },
});

// ---------- taken ----------
// Een taak wijst naar de handeling die haar afrondt. Wie de handeling doet, rondt de
// taak af: de module zet taak.klaar bij de commits van die handeling.

const taak = {
  id: (zaak, naam) => `${zaak}/taak/${naam}`,
  // Open de taak; bestaat ze al (afgerond of vervallen), dan gaat ze weer open.
  open: (zaak, naam, t, nu) => {
    const id = taak.id(zaak, naam);
    const data = { module: MODULE, zaak, naam, status: "open", aangemaakt: nu, ...t };
    return bestaat(id) ? wijzig(id, { ...data, afgerond: null }) : maak(id, "openevents.taak", data);
  },
  // Afronden of laten vervallen van een taak die er niet is, doet niets (null).
  klaar: (zaak, naam, nu) => (bestaat(taak.id(zaak, naam)) ? wijzig(taak.id(zaak, naam), { status: "afgerond", afgerond: nu }) : null),
  vervalt: (zaak, naam) => (bestaat(taak.id(zaak, naam)) ? wijzig(taak.id(zaak, naam), { status: "vervallen" }) : null),
  // Als handeling, voor reageer en wekker.
  handeling: (commit) => (commit ? { type: "openevents.taak.gewijzigd", subject: commit.resourceId, data: { commits: [commit] } } : null),
};

// ---------- lezen ----------
// Met de rechten van de module (rol systeem), niet die van de gebruiker: een module
// moet bijvoorbeeld meldingen van anderen zien om dubbele te herkennen. Wat ze ziet,
// gaat alleen naar buiten als ze het zelf in een commit zet.

function vraag(v) {
  const r = JSON.parse(__openevents(JSON.stringify(v)));
  if (r && r.fout) throw new Error(r.fout);
  return r;
}

// De stand van een resource, of null.
const stand = (subject) => vraag({ op: "stand", subject }).stand;
const bestaat = (subject) => stand(subject) != null;

// Resultaten van een query: filter in CQL2-tekst of -JSON. opties: { sort, pageSize, fields }.
const query = (type, filter, opties) => vraag({ op: "query", type, filter, ...(opties || {}) }).results;

// ---------- basisregistraties (de demo-stand-in van BRP en BAG) ----------

const _eq = (veld, waarde) => ({ op: "=", args: [{ property: veld }, waarde] });
const brp = {
  // De persoon die bij een actor hoort, of null.
  persoon(actor) {
    const r = query("nl.vng.basisregistraties.persoon", _eq("actor", actor));
    return r.length ? r[0] : null;
  },
  // De actors van de ouders van een persoon (het id van de persoon).
  ouders: (kind) => query("nl.vng.basisregistraties.persoon", null, { pageSize: 1000 }).filter((p) => (p.kinderen || []).includes(kind)).map((p) => p.actor),
};
const bag = {
  // Een BAG-adres als de bouwsteen Adres uit de formulieren.
  alsAdres(a) {
    if (!a) return null;
    return {
      nummeraanduiding: a._meta.subject, postcode: a.postcode, huisnummer: Number(a.huisnummer),
      ...(a.huisletter ? { huisletter: a.huisletter } : {}),
      ...(a.huisnummertoevoeging ? { huisnummertoevoeging: a.huisnummertoevoeging } : {}),
      straat: a.straat, woonplaats: a.woonplaats,
    };
  },
  // Het BAG-adres bij een ingevuld Adres: op nummeraanduiding, of op postcode, huisnummer,
  // huisletter en toevoeging (die moeten dan precies kloppen). Null als het er niet is.
  zoek(adres) {
    if (!adres) return null;
    if (typeof adres === "string") adres = { nummeraanduiding: adres };
    if (adres.nummeraanduiding) {
      const a = stand(adres.nummeraanduiding);
      return a && a._meta.type === "nl.vng.basisregistraties.adres" ? a : null;
    }
    const pc = String(adres.postcode || "").replace(/\s+/g, "").toUpperCase();
    const klein = (s) => String(s || "").toLowerCase();
    const r = query("nl.vng.basisregistraties.adres", { op: "and", args: [_eq("postcode", pc), _eq("huisnummer", String(adres.huisnummer))] })
      .filter((a) => klein(a.huisletter) === klein(adres.huisletter) && klein(a.huisnummertoevoeging) === klein(adres.huisnummertoevoeging));
    return r.length === 1 ? r[0] : null;
  },
  // "Kerkstraat 1A-2, 1234 AB Demodam"
  leesbaar(a) {
    if (!a) return "";
    const nr = `${a.huisnummer}${a.huisletter || ""}${a.huisnummertoevoeging ? "-" + a.huisnummertoevoeging : ""}`;
    return `${a.straat} ${nr}, ${String(a.postcode).replace(/^(\d{4})/, "$1 ")} ${a.woonplaats}`;
  },
};

// ---------- antwoorden ----------

const weiger = (reden) => ({ weiger: reden });
// Lege plekken (een taak of wekker die er niet was) vallen weg.
const klaar = (commits, extra) => ({ commits: commits.filter(Boolean), ...(extra || {}) });

// Afstand in meters tussen twee punten [lon, lat] (haversine).
function afstand(a, b) {
  const r = (x) => (x * Math.PI) / 180;
  const dLat = r(b[1] - a[1]), dLon = r(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[1])) * Math.cos(r(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

// Het deel van een handelingstype na het prefix: soort("nl.x.aanvraag.ingediend", "nl.x.aanvraag.") is "ingediend".
const soortVan = (type, prefix) => (type.startsWith(prefix) ? type.slice(prefix.length) : type);
