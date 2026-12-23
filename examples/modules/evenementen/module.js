// Evenementen (Gemeentewet art. 174; model-APV art. 2:24 tot en met 2:26).
//
// - Vooraankondiging: op de kalender, met een signaal als er op dezelfde dag op dezelfde
//   plek (of vlakbij) al iets staat.
// - Klein evenement: melden is genoeg. De burgemeester kan het binnen een paar dagen
//   verbieden; gebeurt dat niet, dan mag het.
// - Anders een vergunning. Bij het indienen kijkt de module meteen of alles erbij zit
//   (de eerste kwaliteitscheck die Veiligheidsregio Groningen vraagt).
// - De risicoscan geeft categorie A, B of C. Bij B en C adviseren de hulpdiensten in
//   dezelfde zaak. Ze zien elkaars advies; een vertrouwelijke toelichting niet.
// - Van een negatief advies afwijken kan, met motivering. Bij C besluit de burgemeester.
// - Op de dag een schouw, binnen vier weken een evaluatie.
//
// VOORBEELDWAARDEN: de APV laat aantallen en termijnen aan de gemeente. De
// indieningstermijnen (8 en 12 weken), de evaluatie en de aanvulling van twee weken
// volgen Haarlemmermeer (CVDR663362). De punten van de risicoscan en de leges zijn verzonnen.

const P = "nl.vng.evenementen.";
const E = P + "evenement", AD = P + "advies";
const h = (s) => E + "." + s;
const TEAM = "evenementen";

const REGEL = {
  klein: { bezoekers: 100, vanaf: 9, tot: 23, meldWerkdagen: 10, verbiedDagen: 5 },
  indienWeken: { A: 8, B: 8, C: 12 },
  beslisWeken: 8, herstelDagen: 14, adviesWerkdagen: { B: 10, C: 15 }, evaluatieWeken: 4, botsMeter: 500,
  leges: { A: 15000, B: 60000, C: 250000 },
};
const PARTNERS = { A: [], B: ["politie", "brandweer"], C: ["politie", "brandweer", "ghor", "verkeer"] };
const NAAM = { politie: "Politie", brandweer: "Brandweer", ghor: "GHOR", verkeer: "Verkeer" };
const DICHT = ["geweigerd", "verboden", "ingetrokken", "afgelast", "buiten-behandeling", "geevalueerd"];

// Lokale tijd: de klok van Nederland, zonder tijdzonebibliotheek (zomertijd van de laatste
// zondag van maart tot de laatste zondag van oktober, 01:00 UTC).
function lokaalUur(iso) {
  const d = new Date(iso), j = d.getUTCFullYear();
  const zondag = (m) => { const x = new Date(Date.UTC(j, m + 1, 0, 1)); x.setUTCDate(x.getUTCDate() - x.getUTCDay()); return x; };
  const zomer = d >= zondag(2) && d < zondag(9);
  const l = new Date(d.getTime() + (zomer ? 2 : 1) * 3600000);
  return { dag: l.toISOString().slice(0, 10), uur: l.getUTCHours() + l.getUTCMinutes() / 60 };
}

function klein(d) {
  const k = d.kenmerken || {}, a = lokaalUur(d.begin), z = lokaalUur(d.eind), r = REGEL.klein, niet = [];
  if (d.bezoekers > r.bezoekers) niet.push(`meer dan ${r.bezoekers} bezoekers`);
  if (a.dag !== z.dag) niet.push("langer dan een dag");
  else if (a.uur < r.vanaf || z.uur > r.tot) niet.push(`buiten ${r.vanaf}.00 tot ${r.tot}.00 uur`);
  if (k.wegafsluiting) niet.push("er gaat een weg dicht");
  if (k.tentOfPodium) niet.push("er komt een tent of podium");
  if (k.alcohol) niet.push("er wordt alcohol geschonken");
  if (k.vuurwerkOfVuur) niet.push("vuurwerk of open vuur");
  return niet;
}

// Risicoscan met een activiteiten-, publieks- en ruimtelijk profiel.
function risico(d) {
  const k = d.kenmerken || {}, punten = [];
  const p = (n, waarom, als) => { if (als) punten.push({ punten: n, waarom }); };
  p(1, "meer dan 500 bezoekers", d.bezoekers > 500 && d.bezoekers <= 2000);
  p(3, "meer dan 2.000 bezoekers", d.bezoekers > 2000 && d.bezoekers <= 10000);
  p(6, "meer dan 10.000 bezoekers", d.bezoekers > 10000);
  p(1, "versterkte muziek", k.versterkteMuziek);
  p(1, "alcohol", k.alcohol);
  p(2, "veel alcoholgebruik verwacht", k.alcoholgebruikVerwacht === "veel");
  p(1, "tent, podium of tribune", k.tentOfPodium);
  p(1, "wegafsluiting", k.wegafsluiting);
  p(2, "vuurwerk of open vuur", k.vuurwerkOfVuur);
  p(2, "op of bij het water", k.water);
  p(2, "overnachten op het terrein", k.kamperen);
  p(1, "vooral jongeren", k.publiek === "jongeren");
  p(5, "rivaliserende groepen", k.publiek === "rivaliserend");
  const totaal = punten.reduce((t, x) => t + x.punten, 0);
  return { totaal, punten, categorie: totaal >= 9 ? "C" : totaal >= 4 ? "B" : "A" };
}

const PLATTEGROND = { opSchaal: "schaal", nooduitgangen: "nooduitgangen", blusmiddelen: "blusmiddelen", afmetingen: "afmetingen van bouwsels", legenda: "legenda", noordpijl: "noordpijl", calamiteitenroute: "route voor hulpdiensten" };

function nodig(d, categorie) {
  const k = d.kenmerken || {};
  return ["plattegrond", ...(categorie !== "A" ? ["veiligheidsplan"] : []), ...(k.wegafsluiting ? ["verkeersplan"] : []),
    ...(k.versterkteMuziek ? ["geluidsplan"] : []), ...(k.tentOfPodium ? ["constructie"] : []), ...(categorie === "C" ? ["zorgplan"] : [])];
}
function ontbreekt(d, categorie) {
  const docs = d.documenten || {};
  const uit = nodig(d, categorie).filter((x) => !docs[x]);
  if (docs.plattegrond) {
    const mist = Object.entries(PLATTEGROND).filter(([k]) => !docs.plattegrond[k]).map(([, v]) => v);
    if (mist.length) uit.push(`op de plattegrond: ${mist.join(", ")}`);
  }
  return uit;
}

// Evenementen die tegelijk en vlakbij zijn.
function botsingen(zaak, d) {
  const cql = { op: "and", args: [{ op: "<=", args: [{ property: "begin" }, d.eind] }, { op: ">=", args: [{ property: "eind" }, d.begin] }] };
  const punt = (l) => (l && l.lon != null && l.lat != null ? [l.lon, l.lat] : null);
  return query(E, cql, { pageSize: 200 }).filter((x) => {
    if (x._meta.subject === zaak || DICHT.includes(x.status)) return false;
    const a = punt(x.locatie), b = punt(d.locatie);
    return a && b ? afstand(a, b) <= REGEL.botsMeter : x.locatie.omschrijving.toLowerCase() === d.locatie.omschrijving.toLowerCase();
  }).map((x) => x._meta.subject);
}

const velden = (i, d) => ({
  organisator: i.actor.id, organisatorNaam: i.actor.claims.organisatie || i.actor.claims.naam || "Organisator", ...(i.actor.claims.kvk ? { kvk: i.actor.claims.kvk } : {}),
  gemeente: d.gemeente || "Demodam", naam: d.naam, soort: d.soort, locatie: d.locatie, begin: d.begin, eind: d.eind, bezoekers: d.bezoekers,
  ...(d.kenmerken ? { kenmerken: d.kenmerken } : {}), ...(d.documenten ? { documenten: d.documenten } : {}), team: TEAM,
});

const opruimen = (zaak) => [
  ...["melding", "controleren", "aanvullen", "besluiten", "schouw", "evaluatie"].map((x) => taak.vervalt(zaak, x)),
  ...["verbieden", "aanvullen", "beslissen", "advies", "geweest", "evaluatie"].map((x) => wekkers.annuleer(zaak, x)),
  ...query(AD, `zaak = '${zaak}' AND status = 'gevraagd'`).flatMap((a) => [wijzig(a._meta.subject, { status: "vervallen" }), taak.vervalt(zaak, "advies-" + a.partner)]),
];

const besluit = (zaak, v, i, b) => maak(`${zaak}/besluit`, P + "besluit", {
  zaak, voor: v.organisator, ...b, door: i.actor.id, namens: "de burgemeester", datum: i.nu, rechtsmiddel: "bezwaar binnen zes weken",
});

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, v = i.stand, nu = i.nu, zaak = e.subject;
  if (e.type === AD + ".uitgebracht") return advies(i, d, v, nu, zaak);
  const soort = soortVan(e.type, E + ".");

  if (soort === "vooraangekondigd" || soort === "aangevraagd") {
    if (v && !(soort === "aangevraagd" && v.status === "kalender" && v.organisator === i.actor.id)) return weiger("Dit evenement bestaat al.");
    if (d.eind <= d.begin) return weiger("Het eind ligt voor het begin.");
    if (d.begin <= nu) return weiger("Het evenement moet nog komen.");
    const bots = botsingen(zaak, d);
    const zet = (data) => (v ? wijzig(zaak, data) : maak(zaak, E, data));
    if (soort === "vooraangekondigd") return klaar([zet({ ...velden(i, d), procedure: "vooraankondiging", status: "kalender", botstMet: bots })]);
    const nummer = v && v.nummer ? {} : { nummer: { $counter: "EV-{jaar}-{n:5}" } };

    if (!klein(d).length) {
      const r = REGEL.klein;
      if (tijd.datum(nu) > tijd.datum(tijd.werkdagen(d.begin, -r.meldWerkdagen))) return weiger(`Meld een klein evenement minstens ${r.meldWerkdagen} werkdagen vooraf.`);
      const tot = tijd.eindeDag(tijd.dagen(nu, r.verbiedDagen));
      return klaar([
        zet({ ...velden(i, d), ...nummer, procedure: "melding", status: "gemeld", ingediend: nu, beslisTot: tot, botstMet: bots }),
        taak.open(zaak, "melding", { titel: `Melding bekijken: ${d.naam}`, team: TEAM, handeling: h("verboden"), deadline: tot, toelichting: "Niets doen betekent dat het mag. Verbieden kan alleen met een grond uit de APV." }, nu),
        wekkers.zet(zaak, "verbieden", tot),
      ]);
    }
    const r = risico(d), mist = ontbreekt(d, r.categorie);
    const teLaat = tijd.datum(tijd.weken(nu, REGEL.indienWeken[r.categorie])) > tijd.datum(d.begin);
    return klaar([
      zet({ ...velden(i, d), ...nummer, procedure: "vergunning", risico: r, ontbreekt: mist, teLaat, botstMet: bots, ingediend: nu, ...termijn(zaak, nu, mist) }),
      ...volgende(zaak, d, mist, i.actor.id, nu),
      wekkers.zet(zaak, "beslissen", tijd.eindeDag(tijd.weken(nu, REGEL.beslisWeken))),
    ]);
  }
  if (!v) return weiger("Dit evenement bestaat niet.");
  if (DICHT.includes(v.status)) return weiger(`Dit evenement is ${v.status}.`);

  if (soort === "aangevuld") {
    if (v.status !== "onvolledig") return weiger("Er is geen aanvulling gevraagd.");
    const nieuw = { ...v, kenmerken: { ...(v.kenmerken || {}), ...(d.kenmerken || {}) }, documenten: { ...(v.documenten || {}), ...d.documenten,
      ...(d.documenten.plattegrond ? { plattegrond: { ...((v.documenten || {}).plattegrond || {}), ...d.documenten.plattegrond } } : {}) } };
    const r = risico(nieuw), mist = ontbreekt(nieuw, r.categorie);
    if (mist.length) return klaar([wijzig(zaak, { documenten: nieuw.documenten, kenmerken: nieuw.kenmerken, risico: r, ontbreekt: mist })]);
    // De beslistermijn stond stil zolang de aanvraag onvolledig was (Awb art. 4:15).
    const stil = Math.max(0, tijd.verschilDagen(v.ingediend, nu));
    const beslisTot = tijd.eindeDag(tijd.dagen(v.beslisTot, stil));
    return klaar([
      wijzig(zaak, { documenten: nieuw.documenten, kenmerken: nieuw.kenmerken, risico: r, ontbreekt: [], status: "ingediend", herstelTot: null, beslisTot }),
      taak.klaar(zaak, "aanvullen", nu), wekkers.annuleer(zaak, "aanvullen"), wekkers.verzet(zaak, "beslissen", beslisTot),
      controleTaak(zaak, v.naam, nu),
    ]);
  }
  if (soort === "gecontroleerd") {
    if (v.status !== "ingediend") return weiger(v.status === "onvolledig" ? `Er ontbreekt nog: ${v.ontbreekt.join("; ")}.` : "Dit evenement is al ingedeeld.");
    const cat = d.categorie || v.risico.categorie;
    if (cat !== v.risico.categorie && !d.motivering) return weiger(`De risicoscan geeft ${v.risico.categorie}. Motiveer een andere categorie.`);
    const extra = ontbreekt(v, cat);
    if (extra.length) return weiger(`Bij categorie ${cat} hoort ook: ${extra.join("; ")}.`);
    const partners = PARTNERS[cat];
    const tot = partners.length ? tijd.eindeDag(tijd.werkdagen(nu, REGEL.adviesWerkdagen[cat])) : null;
    return klaar([
      wijzig(zaak, { categorie: cat, behandelaar: i.actor.id, status: partners.length ? "advies" : "besluiten", ...(d.motivering ? { risico: { ...v.risico, afwijking: d.motivering } } : {}) }),
      taak.klaar(zaak, "controleren", nu),
      ...partners.flatMap((p) => [
        maak(`${zaak}/advies/${p}`, AD, { zaak, partner: p, team: p, gevraagd: nu, deadline: tot, status: "gevraagd" }),
        taak.open(zaak, "advies-" + p, { titel: `Advies ${NAAM[p]}: ${v.naam} (${cat})`, team: p, handeling: AD + ".uitgebracht", onderwerp: `${zaak}/advies/${p}`, deadline: tot }, nu),
      ]),
      ...(partners.length ? [wekkers.zet(zaak, "advies", tot)] : [besluitTaak(zaak, { ...v, categorie: cat }, nu)]),
    ]);
  }
  if (soort === "buiten-behandeling") {
    if (!["onvolledig", "ingediend"].includes(v.status)) return weiger("Dat kan alleen voor de inhoudelijke behandeling.");
    if (v.status === "onvolledig" && nu < v.herstelTot && !v.teLaat) return weiger(`De organisator mag nog aanvullen tot ${tijd.leesbaar(v.herstelTot)}.`);
    if (v.status === "ingediend" && !v.teLaat) return weiger("De aanvraag is op tijd en volledig.");
    return klaar([...opruimen(zaak), wijzig(zaak, { status: "buiten-behandeling", evaluatie: { reden: d.reden }, afgesloten: nu })]);
  }
  if (soort === "verboden") {
    if (v.status !== "gemeld") return weiger("Verbieden kan alleen bij een melding, binnen de termijn.");
    return klaar([besluit(zaak, v, i, { uitkomst: "verboden", weigeringsgrond: d.weigeringsgrond, motivering: d.motivering }), ...opruimen(zaak), taak.klaar(zaak, "melding", nu), wijzig(zaak, { status: "verboden", besluit: `${zaak}/besluit`, afgesloten: nu })]);
  }
  if (soort === "verdaagd") {
    if (!["ingediend", "advies", "besluiten"].includes(v.status)) return weiger("Er loopt geen beslistermijn.");
    if (v.verdaagd) return weiger("De termijn is al een keer verlengd.");
    const beslisTot = tijd.eindeDag(tijd.weken(v.beslisTot, d.weken));
    if (beslisTot > v.begin) return weiger("Dan is het besluit er pas na het evenement.");
    return klaar([wijzig(zaak, { verdaagd: true, beslisTot }), wekkers.verzet(zaak, "beslissen", beslisTot)]);
  }
  if (soort === "besloten") {
    if (v.status !== "besluiten") return weiger(v.status === "advies" ? "Wacht op de adviezen, of tot de adviestermijn voorbij is." : "Dit evenement is nog niet klaar voor een besluit.");
    if (v.categorie === "C" && i.actor.claims.team !== "burgemeester") return weiger("Over een C-evenement besluit de burgemeester zelf.");
    const adviezen = query(AD, `zaak = '${zaak}'`);
    const negatief = adviezen.filter((a) => a.oordeel === "negatief");
    if (d.uitkomst === "verleend" && negatief.length && !d.motivering) return weiger(`Negatief advies van ${negatief.map((a) => NAAM[a.partner]).join(" en ")}: motiveer waarom u afwijkt.`);
    if (d.uitkomst === "geweigerd" && !(d.weigeringsgrond && d.motivering)) return weiger("Weigeren kan alleen met een grond uit de APV en een motivering.");
    const verleend = d.uitkomst === "verleend";
    const voorwaarden = verleend ? [...new Set([...adviezen.flatMap((a) => a.voorwaarden || []), ...(d.voorwaarden || [])])] : [];
    return klaar([
      besluit(zaak, v, i, { uitkomst: d.uitkomst, voorwaarden, ...(d.motivering ? { motivering: d.motivering } : {}), ...(verleend ? {} : { weigeringsgrond: d.weigeringsgrond }) }),
      ...opruimen(zaak), taak.klaar(zaak, "besluiten", nu),
      wijzig(zaak, { status: d.uitkomst, besluit: `${zaak}/besluit`, ...(verleend ? {} : { afgesloten: nu }) }),
      ...(verleend ? naBesluit(zaak, v, nu) : []),
    ]);
  }
  if (soort === "geschouwd") {
    if (v.status !== "verleend") return weiger("Een schouw kan alleen bij een verleende vergunning.");
    if (!d.akkoord && !(d.punten || []).length) return weiger("Schrijf op wat er niet in orde is.");
    return klaar([wijzig(zaak, { schouw: { akkoord: d.akkoord, punten: d.punten || [], door: i.actor.id, op: nu } }), ...(d.akkoord ? [taak.klaar(zaak, "schouw", nu)] : [])]);
  }
  if (soort === "afgelast" || soort === "ingetrokken") {
    if (v.status === "geweest") return weiger("Het evenement is al geweest.");
    if (soort === "ingetrokken" && ["verleend", "akkoord"].includes(v.status)) return weiger("Er is al besloten. Gaat het niet door? Kies dan afgelasten.");
    return klaar([...opruimen(zaak), wijzig(zaak, { status: soort, ...(d.reden ? { evaluatie: { reden: d.reden } } : {}), afgesloten: nu })]);
  }
  if (soort === "melding-akkoord") {
    if (v.status !== "gemeld") return weiger("Er ligt geen melding.");
    return klaar([wijzig(zaak, { status: "akkoord" }), taak.klaar(zaak, "melding", nu), ...naBesluit(zaak, v, nu)]);
  }
  if (soort === "adviestermijn-verstreken") {
    if (v.status !== "advies") return weiger("Er wordt niet op advies gewacht.");
    return klaar([wijzig(zaak, { status: "besluiten" }), besluitTaak(zaak, v, nu)]);
  }
  if (soort === "geweest") {
    const moet = v.procedure === "vergunning" && v.categorie !== "A";
    return klaar([
      wijzig(zaak, { status: moet ? "geweest" : "geevalueerd", ...(moet ? {} : { afgesloten: nu }) }), taak.vervalt(zaak, "schouw"),
      ...(moet ? [taak.open(zaak, "evaluatie", { titel: `Evalueren met de partners: ${v.naam}`, team: TEAM, handeling: h("geevalueerd"), deadline: tijd.eindeDag(tijd.weken(v.eind, REGEL.evaluatieWeken)) }, nu)] : []),
    ]);
  }
  if (soort === "geevalueerd") {
    if (v.status !== "geweest") return weiger("Evalueren kan na het evenement.");
    return klaar([wijzig(zaak, { status: "geevalueerd", evaluatie: { ...d, door: i.actor.id, op: nu }, afgesloten: nu }), taak.klaar(zaak, "evaluatie", nu)]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

const termijn = (zaak, nu, mist) => ({
  status: mist.length ? "onvolledig" : "ingediend", beslisTot: tijd.eindeDag(tijd.weken(nu, REGEL.beslisWeken)),
  ...(mist.length ? { herstelTot: tijd.eindeDag(tijd.dagen(nu, REGEL.herstelDagen)) } : {}),
});
const controleTaak = (zaak, naam, nu) => taak.open(zaak, "controleren", { titel: `Aanvraag controleren en indelen: ${naam}`, team: TEAM, handeling: h("gecontroleerd"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 5)) }, nu);
const besluitTaak = (zaak, v, nu) => taak.open(zaak, "besluiten", { titel: `Besluiten over ${v.naam}`, team: v.categorie === "C" ? "burgemeester" : TEAM, handeling: h("besloten"), deadline: v.beslisTot }, nu);
const volgende = (zaak, d, mist, organisator, nu) => {
  if (!mist.length) return [controleTaak(zaak, d.naam, nu)];
  const tot = tijd.eindeDag(tijd.dagen(nu, REGEL.herstelDagen));
  return [taak.open(zaak, "aanvullen", { titel: `Vul uw aanvraag aan: ${d.naam}`, voor: organisator, handeling: h("aangevuld"), deadline: tot, toelichting: `Er ontbreekt: ${mist.join("; ")}.` }, nu), wekkers.zet(zaak, "aanvullen", tot)];
};
const naBesluit = (zaak, v, nu) => [
  ...(v.categorie && v.categorie !== "A" ? [taak.open(zaak, "schouw", { titel: `Schouw voor de opening: ${v.naam}`, team: TEAM, handeling: h("geschouwd"), deadline: v.begin }, nu)] : []),
  wekkers.zet(zaak, "geweest", tijd.dagen(v.eind, 1)),
];

function advies(i, d, a, nu, id) {
  if (!a) return weiger("Deze adviesvraag bestaat niet.");
  if (d.oordeel === "negatief" && !d.toelichting) return weiger("Licht een negatief advies toe.");
  if (d.oordeel === "positief-met-voorwaarden" && !(d.voorwaarden || []).length) return weiger("Noem de voorwaarden.");
  const v = stand(a.zaak);
  const open = query(AD, `zaak = '${a.zaak}' AND status = 'gevraagd'`).filter((x) => x._meta.subject !== id);
  const wachtNog = v.status === "advies" && open.length;
  return klaar([
    wijzig(id, { status: "uitgebracht", oordeel: d.oordeel, voorwaarden: d.voorwaarden || [], ...(d.toelichting ? { toelichting: d.toelichting } : {}), door: i.actor.id, uitgebracht: nu }),
    ...(d.vertrouwelijk ? [maak(`${id}/vertrouwelijk`, P + "vertrouwelijk", { zaak: a.zaak, advies: id, team: a.team, tekst: d.vertrouwelijk, door: i.actor.id, op: nu })] : []),
    taak.klaar(a.zaak, "advies-" + a.partner, nu),
    ...(v.status === "advies" && !wachtNog ? [wijzig(a.zaak, { status: "besluiten" }), wekkers.annuleer(a.zaak, "advies"), besluitTaak(a.zaak, v, nu)] : []),
  ]);
}

function reageer(i) {
  const e = i.event, v = i.stand, zaak = e.subject, nu = i.nu;
  if (!v || !v.procedure) return null;
  const soort = soortVan(e.type, E + ".");
  const naar = (sleutel, onderwerp, tekst) => verstuur(zaak, sleutel, v.organisator, onderwerp, tekst, nu);
  const bots = (v.botstMet || []).length ? "\n\nLet op: er staat in die periode al een evenement op of bij deze plek. We nemen daarover contact op." : "";
  if (soort === "vooraangekondigd") return { handelingen: [naar("kalender", `${v.naam} staat op de kalender`, `Dit is nog geen vergunning. Vraag die op tijd aan.${bots}`)] };
  if (soort === "aangevraagd") {
    if (v.procedure === "melding") return { handelingen: [naar("ontvangen", "We hebben uw melding ontvangen", `U hoeft geen vergunning aan te vragen. Hoort u voor ${tijd.leesbaar(v.beslisTot)} niets, dan mag ${v.naam} doorgaan.${bots}`)] };
    const laat = v.teLaat ? "\n\nU bent laat. We kunnen niet beloven dat het besluit er op tijd is." : "";
    if (v.status === "onvolledig") return { handelingen: [naar("aanvullen", "Vul uw aanvraag aan", `Er ontbreekt: ${v.ontbreekt.join("; ")}. Stuur dit voor ${tijd.leesbaar(v.herstelTot)}.${laat}${bots}`)] };
    return { handelingen: [naar("ontvangen", "Uw aanvraag is volledig", `U hoort voor ${tijd.leesbaar(v.beslisTot)} of ${v.naam} door mag gaan.${laat}${bots}`)] };
  }
  if (soort === "aangevuld") return { handelingen: [v.status === "ingediend"
    ? naar("volledig", "Uw aanvraag is nu volledig", `U hoort voor ${tijd.leesbaar(v.beslisTot)} van ons.`)
    : naar("nog-onvolledig-" + tijd.datum(nu), "Er ontbreekt nog iets", `Er ontbreekt nog: ${v.ontbreekt.join("; ")}.`)] };
  if (soort === "verdaagd") return { handelingen: [naar("verdaagd", "We hebben meer tijd nodig", `U hoort nu voor ${tijd.leesbaar(v.beslisTot)} van ons.`)] };
  if (soort === "buiten-behandeling") return { handelingen: [naar("besluit", "We behandelen uw aanvraag niet", `${v.evaluatie.reden}\n\nNiet eens? U kunt binnen zes weken bezwaar maken.`)] };
  if (soort === "verboden") return { handelingen: [naar("besluit", "Uw evenement mag niet doorgaan", `${stand(v.besluit).motivering}\n\nNiet eens? U kunt binnen zes weken bezwaar maken. Heeft het haast, vraag de rechter dan om een voorlopige voorziening.`)] };
  if (soort === "besloten") {
    const b = stand(v.besluit);
    if (b.uitkomst === "geweigerd") return { handelingen: [naar("besluit", "U krijgt geen vergunning", `${b.motivering}\n\nNiet eens? U kunt binnen zes weken bezwaar maken.`)] };
    return { handelingen: [
      naar("besluit", "U krijgt een vergunning", `${v.naam} mag doorgaan. ${b.voorwaarden.length ? `Voorwaarden: ${b.voorwaarden.join("; ")}.` : ""}\n\nNiet eens met een voorwaarde? U kunt binnen zes weken bezwaar maken.`),
      { type: "nl.vng.betalingen.betaling.gevraagd", subject: `${zaak}/betaling/leges`, data: { zaak, voor: v.organisator, bedrag: REGEL.leges[v.categorie], omschrijving: `leges evenementenvergunning ${v.nummer}`, termijnDagen: 30 } },
      ...PARTNERS[v.categorie].map((p) => verstuur(zaak, "besluit-" + p, "team:" + p, `Vergunning verleend: ${v.naam}`, "Het besluit en de voorwaarden staan in de zaak.", nu)),
    ] };
  }
  if (soort === "geschouwd" && !v.schouw.akkoord) return { handelingen: [naar("schouw-" + nu, "Los dit op voor de opening", `${v.schouw.punten.join("; ")}. Daarna komen we opnieuw kijken. Tot die tijd mag het evenement niet open.`)] };
  if (soort === "afgelast") return { handelingen: [naar("afgelast", `${v.naam} gaat niet door`, v.evaluatie.reden),
    ...PARTNERS[v.categorie || "A"].map((p) => verstuur(zaak, "afgelast-" + p, "team:" + p, `Afgelast: ${v.naam}`, v.evaluatie.reden, nu))] };
  return null;
}

function wekker(i) {
  const w = i.wekker, v = i.stand, zaak = w.zaak, nu = i.nu;
  if (!v || DICHT.includes(v.status)) return null;
  const team = (sleutel, onderwerp, tekst) => verstuur(zaak, sleutel, "team:" + TEAM, onderwerp, tekst, nu);
  if (w.naam === "verbieden" && v.status === "gemeld") return { handelingen: [
    { type: h("melding-akkoord"), subject: zaak, data: {} },
    verstuur(zaak, "akkoord", v.organisator, `${v.naam} mag doorgaan`, "We hebben geen bezwaar tegen uw melding. Veel plezier.", nu)] };
  if (w.naam === "aanvullen" && v.status === "onvolledig") return { handelingen: [team("aanvulling-uitgebleven", "Aanvulling niet ontvangen", `${v.naam}: laat de aanvraag buiten behandeling of bel de organisator.`)] };
  if (w.naam === "advies" && v.status === "advies") {
    const mist = query(AD, `zaak = '${zaak}' AND status = 'gevraagd'`).map((a) => NAAM[a.partner]);
    return { handelingen: [{ type: h("adviestermijn-verstreken"), subject: zaak, data: {} }, team("advies-te-laat", "Adviestermijn voorbij", `Nog geen advies van ${mist.join(" en ")}. Besluiten kan nu; bel eerst.`)] };
  }
  if (w.naam === "beslissen" && ["ingediend", "advies", "besluiten"].includes(v.status)) return { handelingen: [team("beslistermijn", "Beslistermijn verstreken", `${v.naam}: er had voor ${tijd.leesbaar(v.beslisTot)} besloten moeten zijn.`)] };
  if (w.naam === "geweest") return { handelingen: [{ type: h("geweest"), subject: zaak, data: {} }] };
  return null;
}

function mogelijk(i) {
  const v = i.stand;
  if (!v) return [h("vooraangekondigd"), h("aangevraagd")];
  if (v.partner) return v.status === "gevraagd" ? [AD + ".uitgebracht"] : [];
  if (!v.procedure) return [];
  return {
    kalender: [h("aangevraagd"), h("ingetrokken")], gemeld: [h("verboden"), h("ingetrokken")], akkoord: [h("afgelast")],
    onvolledig: [h("aangevuld"), h("buiten-behandeling"), h("ingetrokken")], ingediend: [h("gecontroleerd"), h("buiten-behandeling"), h("verdaagd"), h("ingetrokken")],
    advies: [h("verdaagd"), h("ingetrokken")], besluiten: [h("besloten"), h("verdaagd"), h("ingetrokken")],
    verleend: [h("geschouwd"), h("afgelast")], geweest: [h("geevalueerd")],
  }[v.status] || [];
}

function vraag(i) {
  const d = i.data || {};
  if (i.vraag === "check") {
    const niet = klein(d);
    if (!niet.length) return { nodig: "melding", uiterlijk: tijd.datum(tijd.werkdagen(d.begin, -REGEL.klein.meldWerkdagen)), kosten: 0, stukken: [] };
    const r = risico(d);
    return { nodig: "vergunning", waarom: niet, verwachteCategorie: r.categorie, risico: r.punten, uiterlijk: tijd.datum(tijd.weken(d.begin, -REGEL.indienWeken[r.categorie])), kosten: REGEL.leges[r.categorie], stukken: nodig(d, r.categorie), geenGarantie: true };
  }
  if (i.vraag === "kalender") {
    const f = { op: "and", args: [{ op: "<=", args: [{ property: "begin" }, d.tot + "T23:59:59.999Z"] }, { op: ">=", args: [{ property: "eind" }, d.van + "T00:00:00.000Z"] }, ...(d.gemeente ? [{ op: "=", args: [{ property: "gemeente" }, d.gemeente] }] : [])] };
    const lijst = query(E, f, { pageSize: 500 }).filter((x) => !["ingetrokken", "geweigerd", "verboden", "buiten-behandeling", "afgelast"].includes(x.status));
    const tel = (veld, anders) => lijst.reduce((t, x) => { const k = x[veld] || anders; t[k] = (t[k] || 0) + 1; return t; }, {});
    return {
      aantal: lijst.length, perCategorie: tel("categorie", "geen"), perGemeente: tel("gemeente", "onbekend"),
      evenementen: lijst.sort((a, b) => (a.begin < b.begin ? -1 : 1)).map((x) => ({ naam: x.naam, soort: x.soort, gemeente: x.gemeente, plek: x.locatie.omschrijving, begin: x.begin, eind: x.eind, zeker: ["verleend", "akkoord", "geweest", "geevalueerd"].includes(x.status) })),
    };
  }
  return { fout: "Onbekende vraag." };
}
