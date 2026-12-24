// Bijstand voor levensonderhoud (Participatiewet).
//
// - Melding telt: vanaf die dag bestaat recht (art. 44). Jonger dan 27: eerst vier weken
//   zelf zoeken (art. 41), tenzij de gemeente ziet dat dat niet kan.
// - Binnen acht weken een besluit; duurt het langer dan vier weken, dan een voorschot van
//   90% van de norm (art. 52). Een voorschot wordt verrekend, of teruggevraagd.
// - Een ander dan de voorbereider besluit. Een nieuw rekeningnummer telt pas na controle.
// - Elke maand een specificatie: norm, inkomen, maatregel, vakantiegeld, inhouding.
// - Komt er later iets boven water over een oude maand, dan rekent de module die maand
//   opnieuw uit. Te weinig: nabetaling. Te veel: een voorgenomen terugvordering, waar een
//   mens over besluit (art. 58).
//
// NORMEN per 1 juli 2026 (21 jaar tot AOW). VEREENVOUDIGD: een wijziging telt vanaf de
// eerste dag van de maand; geen individuele toeslagen, studietoeslag of loonkostensubsidie;
// de bijverdienregels uit de Participatiewet in balans zijn niet gemodelleerd (de
// medewerker legt een vrijlating vast). Inhouden (5% van de norm met vakantiegeld) is beleid van
// een gemeente (Steenbergen, CVDR718491); de boete volgt de beleidsregels van Hellendoorn
// (CVDR634702). Bij recidive gelden andere boetes: die zijn niet gemodelleerd.

const P = "nl.vng.bijstand.";
const Q = P + "aanvraag.", U = P + "uitkering.", V = P + "vordering.";
const TEAM = "inkomen";

const NORM = {
  alleenstaand: { netto: 134849, inclusief: 141946 }, gehuwd: { netto: 192640, inclusief: 202779 },
};
const REGEL = {
  zoekWeken: 4, jong: 27, beslisWeken: 8, voorschotWeken: 4, voorschotDeel: 0.9, eerderMaanden: 3,
  vermogen: { alleenstaand: 800000, "alleenstaande-ouder": 1600000, gehuwd: 1600000 },
  betaaldag: "25T08:00:00.000Z", inhoudDeel: 0.05, heronderzoekMaanden: 12,
  boete: { verminderd: 0.25, normaal: 0.5, "grove-schuld": 0.75, opzet: 1 },
  boeteMaximum: { verminderd: 290000, normaal: 580000, "grove-schuld": 870000, opzet: 8700000 }, waarschuwingTot: 15000,
};
const DICHT = ["toegekend", "afgewezen", "buiten-behandeling", "ingetrokken"];

// ---------- rekenen ----------

// Kostendelersnorm (art. 22a): (40% + aantal x 30%) / aantal van de gehuwdennorm, per persoon.
function norm(leefvorm, huisgenoten) {
  const mee = (huisgenoten || []).filter((h) => h.leeftijd >= 27 && !h.studeert && !h.commercieel).length;
  const zelf = leefvorm === "gehuwd" ? 2 : 1, aantal = mee + zelf;
  if (!mee) { const n = NORM[leefvorm === "gehuwd" ? "gehuwd" : "alleenstaand"]; return { kostendelers: aantal, norm: n.netto, normInclusief: n.inclusief }; }
  const deel = (zelf * (0.4 + aantal * 0.3)) / aantal;
  return { kostendelers: aantal, norm: Math.round(NORM.gehuwd.netto * deel), normInclusief: Math.round(NORM.gehuwd.inclusief * deel) };
}
const maandVan = (iso) => iso.slice(0, 7);
const plusMaand = (m, n) => maandVan(tijd.maanden(m + "-01T00:00:00.000Z", n));
const dagenIn = (m) => tijd.verschilDagen(m + "-01", plusMaand(m, 1) + "-01");
const maandNaam = (m) => tijd.leesbaar(m + "-01T00:00:00Z").replace(/^1 /, "");
const situatieIn = (u, m) => [...u.situaties].reverse().find((s) => s.per <= m) || u.situaties[0];
const som = (lijst, f) => lijst.reduce((t, x) => t + f(x), 0);

// Het recht over een maand, los van wat er al betaald is.
function recht(u, m, inkomen) {
  const s = situatieIn(u, m), dagen = dagenIn(m);
  const van = maandVan(u.ingang) === m ? Number(u.ingang.slice(8, 10)) : 1;
  const deel = (dagen - van + 1) / dagen;
  const n = Math.round(s.norm * deel);
  const vrij = s.vrijlating && m <= s.vrijlating.tot ? Math.round((inkomen * s.vrijlating.percentage) / 100) : 0;
  const over = u.einde && m > u.einde ? 0 : Math.max(0, n - (inkomen - vrij));
  const pct = som((u.maatregelen || []).filter((x) => x.van <= m && m <= x.tot), (x) => x.percentage);
  const maatregel = Math.min(over, Math.round((n * Math.min(100, pct)) / 100));
  const r = over - maatregel;
  return { norm: n, inkomen, vrijgelaten: vrij, maatregel, recht: r, reservering: Math.round(r * (s.normInclusief / s.norm - 1)) };
}

const maandId = (zaak, m) => `${zaak}/maand/${m}`;
const wie = (x) => ({ inwoner: x.inwoner, ...(x.partner ? { partner: x.partner } : {}) });
const zetMaand = (zaak, u, m, oud, data) => (oud ? wijzig(maandId(zaak, m), data)
  : maak(maandId(zaak, m), P + "maand", { ...wie(u), uitkering: zaak, maand: m, ...data }));
const openVorderingen = (zaak) => query(P + "vordering", `uitkering = '${zaak}' AND status = 'vastgesteld'`).filter((v) => !v.betaling);

// Maak een maand op: wat blijft er over na inhouding op vorderingen, en betaal dat.
function betaalMaand(zaak, u, m, oud, inkomen, extra) {
  const r = recht(u, m, inkomen), commits = [];
  let ruimte = Math.min(r.recht, Math.round(situatieIn(u, m).normInclusief * REGEL.inhoudDeel)), inhouding = 0;
  for (const v of (extra && extra.vorderingen) || openVorderingen(zaak)) {
    const deel = Math.min(ruimte, v.open);
    if (deel <= 0) continue;
    ruimte -= deel; inhouding += deel; v.open -= deel;
    commits.push(wijzig(v._meta.subject, { open: v.open, ...(v.open === 0 ? { status: "voldaan" } : {}) }));
  }
  const uit = r.recht - inhouding;
  commits.push(zetMaand(zaak, u, m, oud, { ...r, inhouding, uitbetaald: uit, status: "betaald" }));
  return { commits, uit };
}
const opdracht = (zaak, naam, bedrag, omschrijving) => ({ id: `${zaak}/uitbetaling/${naam}`, bedrag, omschrijving });
const besluit = (zaak, naam, x, i, b) => maak(`${zaak}/besluit/${naam}`, P + "besluit", { ...wie(x), zaak, door: i.actor.id, datum: i.nu, rechtsmiddel: "bezwaar binnen zes weken", ...b });
const vordering = (zaak, u, nr, soort, bedrag, maanden, reden, nu) => {
  const id = `${zaak}/vordering/${nr}`;
  return [
    maak(id, P + "vordering", { ...wie(u), uitkering: zaak, soort, bedrag, open: bedrag, maanden, reden, status: "voorgenomen", op: nu }),
    taak.open(zaak, "vordering-" + nr, { titel: "Terugvordering beoordelen", team: TEAM, handeling: V + "vastgesteld", onderwerp: id, deadline: tijd.eindeDag(tijd.weken(nu, 8)) }, nu),
  ];
};

// Reken oude maanden opnieuw uit. Het verschil wordt een nabetaling of een vordering.
function herreken(zaak, u, maanden, inkomens, reden, nu) {
  const commits = [], telling = (u.telling || 0) + 1;
  let verschil = 0;
  for (const m of maanden) {
    const oud = stand(maandId(zaak, m));
    if (!oud || oud.status !== "betaald") continue;
    const r = recht(u, m, inkomens[m] != null ? inkomens[m] : oud.inkomen);
    // Vakantiegeld dat al betaald is, telt mee in het verschil.
    verschil += r.recht - oud.recht + (oud.vakantiegeldBetaald ? r.reservering - oud.reservering : 0);
    commits.push(wijzig(maandId(zaak, m), { ...r, herrekend: (oud.herrekend || 0) + 1 }));
  }
  const naam = maanden.length > 1 ? `${maandNaam(maanden[0])} tot en met ${maandNaam(maanden[maanden.length - 1])}` : maandNaam(maanden[0]);
  if (verschil < 0) commits.push(...vordering(zaak, u, telling, "terugvordering", -verschil, maanden, `${reden} (${naam})`, nu));
  return { commits, telling, verschil, opdrachten: verschil > 0 ? [opdracht(zaak, "nabetaling-" + telling, verschil, `nabetaling bijstand ${naam}`)] : [] };
}
const betaaldeMaanden = (zaak, vanaf) => query(P + "maand", `uitkering = '${zaak}' AND status = 'betaald'`, { pageSize: 500 })
  .map((m) => m.maand).filter((m) => m >= vanaf).sort();

// ---------- verwerk ----------

function verwerk(i) {
  const t = i.handeling.type;
  return t.startsWith(Q) ? aanvraag(i, soortVan(t, Q)) : t.startsWith(U) ? uitkering(i, soortVan(t, U)) : vorderingen(i, soortVan(t, V));
}

function aanvraag(i, soort) {
  const zaak = i.handeling.subject, d = i.handeling.data || {}, a = i.stand, nu = i.nu;
  if (soort === "gemeld") {
    if (a) return weiger("Deze melding bestaat al.");
    if (d.namens && i.actor.claims.rol !== "kcc") return weiger("Alleen de balie kan iemand anders melden.");
    if (!d.namens && i.actor.claims.rol === "kcc") return weiger("Voor wie is de melding?");
    const inwoner = d.namens || i.actor.id;
    const loopt = { op: "=", args: [{ property: "inwoner" }, inwoner] };
    if (query(P + "uitkering", loopt).some((x) => x.status !== "beeindigd")) return weiger("Er loopt al een uitkering.");
    if (query(P + "aanvraag", loopt).some((x) => !DICHT.includes(x.status))) return weiger("Er loopt al een aanvraag.");
    const p = brp.persoon(inwoner);
    const jong = p && tijd.jaren(p.geboortedatum + "T00:00:00Z", REGEL.jong) > nu;
    const tot = tijd.dagen(nu, 7 * REGEL.zoekWeken);
    return klaar([
      maak(zaak, P + "aanvraag", { inwoner, gemeld: nu, team: TEAM, status: jong ? "zoektermijn" : "gemeld", ...(jong ? { zoektermijnTot: tot } : {}) }),
      ...(jong ? [wekkers.zet(zaak, "zoektermijn", tot), taak.open(zaak, "zoektermijn", { titel: "Jongere gemeld: kan deze persoon vier weken wachten?", team: TEAM, handeling: Q + "zoektermijn-vervallen", deadline: tijd.eindeDag(tijd.werkdagen(nu, 3)) }, nu)]
        : [taak.open(zaak, "indienen", { titel: "Vul uw aanvraag voor bijstand in", voor: inwoner, handeling: Q + "ingediend" }, nu)]),
    ]);
  }
  if (!a) return weiger("Meld u eerst.");
  if (DICHT.includes(a.status)) return weiger(`Deze aanvraag is ${a.status}.`);
  const indienTaak = () => taak.open(zaak, "indienen", { titel: "Vul uw aanvraag voor bijstand in", voor: a.inwoner, handeling: Q + "ingediend" }, nu);

  if (soort === "zoektermijn-vervallen" || soort === "zoektermijn-voorbij") {
    if (a.status !== "zoektermijn") return weiger("Er loopt geen zoektermijn.");
    return klaar([wijzig(zaak, { status: "gemeld", zoektermijnTot: null }), wekkers.annuleer(zaak, "zoektermijn"), i.actor.claims.rol === "systeem" ? taak.vervalt(zaak, "zoektermijn") : taak.klaar(zaak, "zoektermijn", nu), indienTaak()]);
  }
  if (soort === "ingediend") {
    if (a.status === "zoektermijn") return weiger(`U kunt aanvragen vanaf ${tijd.leesbaar(a.zoektermijnTot)}. Zoek tot die tijd naar werk of een opleiding en bewaar wat u deed. Kunt u niet wachten? Bel ons.`);
    if (a.status !== "gemeld") return weiger("U heeft de aanvraag al ingediend.");
    if (d.leefvorm === "gehuwd" && !d.partner) return weiger("Vul uw partner in: u vraagt samen aan.");
    if (d.partner === a.inwoner) return weiger("Uw partner is iemand anders dan uzelf.");
    if (d.gewensteIngang && d.gewensteIngang < tijd.datum(a.gemeld)) {
      if (d.gewensteIngang < tijd.datum(tijd.maanden(a.gemeld, -REGEL.eerderMaanden))) return weiger("Bijstand kan hooguit drie maanden voor uw melding ingaan.");
      if (!d.redenEerder) return weiger("Schrijf op waarom u zich niet eerder kon melden.");
    }
    const tot = tijd.eindeDag(tijd.weken(nu, REGEL.beslisWeken));
    return klaar([
      wijzig(zaak, { ...d, ...(d.leefvorm === "gehuwd" ? { partnerAkkoord: false } : {}), kostendelers: norm(d.leefvorm, d.huisgenoten).kostendelers, wisselendeInkomsten: !!d.wisselendeInkomsten, status: "ingediend", ingediend: nu, beslisTot: tot }),
      taak.klaar(zaak, "indienen", nu),
      taak.open(zaak, "beoordelen", { titel: "Aanvraag bijstand beoordelen", team: TEAM, handeling: Q + "voorgesteld", deadline: tot }, nu),
      ...(d.leefvorm === "gehuwd" ? [taak.open(zaak, "meetekenen", { titel: "Teken de aanvraag mee", voor: d.partner, handeling: Q + "medeondertekend" }, nu)] : []),
      wekkers.zet(zaak, "voorschot-1", tijd.weken(nu, REGEL.voorschotWeken)), wekkers.zet(zaak, "beslissen", tot),
    ]);
  }
  if (soort === "medeondertekend") {
    if (a.partnerAkkoord !== false) return weiger("Meetekenen is niet nodig.");
    return klaar([wijzig(zaak, { partnerAkkoord: true }), taak.klaar(zaak, "meetekenen", nu)]);
  }
  if (soort === "aanvulling-gevraagd") {
    if (a.status !== "ingediend") return weiger("Opvragen kan zolang u beoordeelt.");
    const tot = tijd.eindeDag(tijd.dagen(nu, d.dagen || 14));
    return klaar([
      wijzig(zaak, { status: "onvolledig", gevraagd: d.wat, gevraagdOp: nu, herstelTot: tot, behandelaar: i.actor.id }),
      taak.open(zaak, "aanvullen", { titel: "Lever gegevens aan voor uw aanvraag", voor: a.inwoner, handeling: Q + "aangevuld", deadline: tot }, nu), wekkers.zet(zaak, "aanvullen", tot),
    ]);
  }
  if (soort === "aangevuld") {
    if (a.status !== "onvolledig") return weiger("Wij vroegen geen gegevens.");
    const beslisTot = tijd.eindeDag(tijd.dagen(a.beslisTot, tijd.verschilDagen(a.gevraagdOp, nu)));
    return klaar([wijzig(zaak, { status: "ingediend", aangeleverd: [...(a.aangeleverd || []), ...d.bijlagen], herstelTot: null, beslisTot }), taak.klaar(zaak, "aanvullen", nu), wekkers.annuleer(zaak, "aanvullen"), wekkers.verzet(zaak, "beslissen", beslisTot)]);
  }
  if (soort === "buiten-behandeling") {
    if (a.status !== "onvolledig") return weiger("Dat kan alleen als gevraagde gegevens ontbreken.");
    if (nu < a.herstelTot) return weiger(`De inwoner heeft nog tot ${tijd.leesbaar(a.herstelTot)}.`);
    return klaar([...afsluiten(zaak, a, nu, "buiten-behandeling"), besluit(zaak, "buiten-behandeling", a, i, { soort: "buiten-behandeling", motivering: d.motivering, grondslag: "Awb art. 4:5" })]);
  }
  if (soort === "voorschot-verstrekt") {
    // Te laat door de inwoner zelf? Dan hoeft het voorschot niet (art. 52 lid 1).
    if (!["ingediend", "toetsen"].includes(a.status)) return weiger("Nu kan er geen voorschot worden verstrekt.");
    if (a.vermogen > REGEL.vermogen[a.leefvorm]) return weiger("Met dit vermogen is er duidelijk geen recht op bijstand.");
    const eerder = a.voorschotten || [], nr = eerder.length + 1;
    const bedrag = Math.round(Math.max(0, norm(a.leefvorm, a.huisgenoten).norm - a.inkomen) * REGEL.voorschotDeel);
    if (!bedrag) return weiger("Het inkomen is hoger dan de norm.");
    const o = opdracht(zaak, "voorschot-" + nr, bedrag, "voorschot bijstand");
    return klaar([wijzig(zaak, { voorschotten: [...eerder, { id: o.id, maand: nr, bedrag, op: nu }], opdrachten: [o] }), wekkers.zet(zaak, "voorschot-" + (nr + 1), tijd.maanden(nu, 1))]);
  }
  if (soort === "voorgesteld") {
    if (a.status !== "ingediend") return weiger(a.status === "onvolledig" ? "Er ontbreken nog gegevens." : "Dit voorstel ligt al bij de toetser.");
    if (d.besluit === "toekenning") {
      if (a.partnerAkkoord === false) return weiger("De partner heeft nog niet meegetekend.");
      if (a.vermogen > REGEL.vermogen[a.leefvorm]) return weiger(`Het vermogen is hoger dan de grens van ${euro(REGEL.vermogen[a.leefvorm])}.`);
      const p = brp.persoon(a.inwoner);
      if (p && tijd.jaren(p.geboortedatum + "T00:00:00Z", 21) > nu && !d.norm) return weiger("Voor iemand jonger dan 21 geldt een andere norm. Vul die in.");
      if (d.eerderAkkoord && !a.gewensteIngang) return weiger("Er is geen eerdere ingangsdatum gevraagd.");
    }
    const nn = norm(a.leefvorm, a.huisgenoten);
    const n = d.norm ? { ...nn, norm: d.norm, normInclusief: Math.round((d.norm * NORM.alleenstaand.inclusief) / NORM.alleenstaand.netto) } : nn;
    const ingang = d.eerderAkkoord ? a.gewensteIngang : a.gewensteIngang > tijd.datum(a.gemeld) ? a.gewensteIngang : tijd.datum(a.gemeld);
    return klaar([
      wijzig(zaak, { status: "toetsen", behandelaar: i.actor.id, voorstel: { besluit: d.besluit, motivering: d.motivering, door: i.actor.id, ...(d.besluit === "toekenning" ? { ingang, ...n } : {}) } }),
      taak.klaar(zaak, "beoordelen", nu), taak.open(zaak, "toetsen", { titel: "Voorstel bijstand toetsen", team: TEAM, handeling: Q + "getoetst", deadline: a.beslisTot }, nu),
    ]);
  }
  if (soort === "getoetst") {
    if (a.status !== "toetsen") return weiger("Er ligt geen voorstel.");
    if (a.voorstel.door === i.actor.id) return weiger("Een ander dan de voorbereider toetst het voorstel.");
    if (!d.akkoord) {
      if (!d.opmerking) return weiger("Schrijf op wat er anders moet.");
      return klaar([wijzig(zaak, { status: "ingediend", voorstel: { ...a.voorstel, terug: d.opmerking } }), taak.klaar(zaak, "toetsen", nu), taak.open(zaak, "beoordelen", { titel: "Voorstel bijstand aanpassen", team: TEAM, handeling: Q + "voorgesteld", deadline: a.beslisTot, toelichting: "De toetser gaf het voorstel terug." }, nu)]);
    }
    const s = a.voorstel;
    if (s.besluit === "afwijzing") return klaar([...afsluiten(zaak, a, nu, "afgewezen"), taak.klaar(zaak, "toetsen", nu), besluit(zaak, "afwijzing", a, i, { soort: "afwijzing", motivering: s.motivering, voorbereid: s.door, grondslag: "Participatiewet art. 11 en 19" })]);
    return toekennen(i, zaak, a, s);
  }
  if (soort === "ingetrokken") return klaar(afsluiten(zaak, a, nu, "ingetrokken"));
  return weiger(`Onbekende handeling ${i.handeling.type}.`);
}

// Afsluiten zonder uitkering: betaalde voorschotten worden een vordering.
function afsluiten(zaak, a, nu, status) {
  const betaald = som(a.voorschotten || [], (v) => v.bedrag);
  return [
    wijzig(zaak, { status, afgesloten: nu }),
    ...["zoektermijn", "indienen", "beoordelen", "meetekenen", "aanvullen", ...(status === "afgewezen" ? [] : ["toetsen"])].map((x) => taak.vervalt(zaak, x)),
    ...["zoektermijn", "aanvullen", "beslissen", "voorschot-" + ((a.voorschotten || []).length + 1)].map((x) => wekkers.annuleer(zaak, x)),
    ...(betaald ? vordering(zaak, a, 1, "voorschot", betaald, [], "voorschot zonder recht op bijstand", nu) : []),
  ];
}

function toekennen(i, zaak, a, s) {
  const nu = i.nu, id = `${zaak}/uitkering`, eerste = maandVan(s.ingang);
  const u = {
    ...wie(a), aanvraag: zaak, ingang: s.ingang, rekening: a.rekening, wisselendeInkomsten: a.wisselendeInkomsten, inkomen: a.inkomen, status: "lopend", team: TEAM, telling: 0, maatregelen: [],
    situaties: [{ per: eerste, leefvorm: a.leefvorm, kostendelers: s.kostendelers, norm: s.norm, normInclusief: s.normInclusief }],
  };
  // Alle maanden waarvan de betaaldag al voorbij is, in een keer.
  const commits = [];
  let m = eerste, totaal = 0;
  while (`${m}-${REGEL.betaaldag}` <= nu) {
    const b = betaalMaand(id, u, m, null, a.inkomen, { vorderingen: [] });
    commits.push(...b.commits); totaal += b.uit; m = plusMaand(m, 1);
  }
  const voorschot = som(a.voorschotten || [], (v) => v.bedrag), rest = totaal - voorschot;
  if (rest > 0) u.opdrachten = [opdracht(id, "eerste", rest, `bijstand vanaf ${tijd.leesbaar(s.ingang)}${voorschot ? `, na aftrek van ${euro(voorschot)} voorschot` : ""}`)];
  if (rest < 0) { u.telling = 1; commits.push(...vordering(id, u, 1, "voorschot", -rest, [], "voorschot hoger dan het recht", nu)); }
  return klaar([
    maak(id, P + "uitkering", u), ...commits,
    besluit(zaak, "toekenning", a, i, { soort: "toekenning", motivering: s.motivering, voorbereid: s.door, bedrag: s.norm, grondslag: "Participatiewet art. 11, 19 en 44" }),
    ...afsluiten(zaak, { ...a, voorschotten: [] }, nu, "toegekend").slice(1).filter((c) => !c || !c.resourceId.endsWith("/taak/toetsen")),
    (a.voorschotten || []).length ? wekkers.annuleer(zaak, "voorschot-" + (a.voorschotten.length + 1)) : null,
    wijzig(zaak, { status: "toegekend", uitkering: id, afgesloten: nu }), taak.klaar(zaak, "toetsen", nu),
    wekkers.zet(id, "maand-" + m, `${m}-${REGEL.betaaldag}`), wekkers.zet(id, "heronderzoek-1", tijd.maanden(nu, REGEL.heronderzoekMaanden)),
  ]);
}

function uitkering(i, soort) {
  const zaak = i.handeling.subject, d = i.handeling.data || {}, u = i.stand, nu = i.nu;
  if (!u) return weiger("Deze uitkering bestaat niet.");
  const inwoner = i.actor.claims.rol === "inwoner";

  if (soort === "inkomsten-opgegeven") {
    const m = d.maand, oud = stand(maandId(zaak, m));
    if (m < maandVan(u.ingang) || m > maandVan(nu) || (u.einde && m > u.einde)) return weiger("Over die maand kunt u niets doorgeven.");
    const basis = { inkomen: d.inkomen, opgaveDoor: inwoner ? "inwoner" : "gemeente" };
    if (!oud || oud.status === "open") return klaar([zetMaand(zaak, u, m, oud, { ...basis, status: "open" }), taak.klaar(zaak, "opgave-" + m, nu)]);
    if (oud.status === "aangehouden") return klaar([wijzig(maandId(zaak, m), basis)]);
    if (oud.status === "wacht-op-opgave") {
      if (u.status === "opgeschort") return klaar([wijzig(maandId(zaak, m), { ...basis, status: "aangehouden" }), taak.klaar(zaak, "opgave-" + m, nu)]);
      const b = betaalMaand(zaak, u, m, oud, d.inkomen);
      return klaar([...b.commits, taak.klaar(zaak, "opgave-" + m, nu), wijzig(zaak, { opdrachten: b.uit ? [opdracht(zaak, m, b.uit, `bijstand ${maandNaam(m)}`)] : [] })]);
    }
    if (oud.inkomen === d.inkomen) return weiger("Dit bedrag stond er al.");
    const h = herreken(zaak, u, [m], { [m]: d.inkomen }, "inkomsten verrekend", nu);
    return klaar([...h.commits, wijzig(maandId(zaak, m), { opgaveDoor: basis.opgaveDoor }), wijzig(zaak, { telling: h.telling, opdrachten: h.opdrachten })]);
  }
  if (u.status === "beeindigd") return weiger("Deze uitkering is beëindigd.");

  if (soort === "maand-berekend") {
    const m = d.maand, oud = stand(maandId(zaak, m)), volgende = plusMaand(m, 1);
    if (oud && oud.status !== "open") return weiger("Deze maand is al berekend.");
    const verder = wekkers.zet(zaak, "maand-" + volgende, `${volgende}-${REGEL.betaaldag}`);
    const inkomen = oud && oud.inkomen != null ? oud.inkomen : u.wisselendeInkomsten ? null : u.inkomen;
    if (u.status === "opgeschort") return klaar([zetMaand(zaak, u, m, oud, { status: "aangehouden", inkomen: inkomen == null ? u.inkomen : inkomen }), verder]);
    if (inkomen == null) return klaar([
      zetMaand(zaak, u, m, oud, { status: "wacht-op-opgave" }), verder,
      taak.open(zaak, "opgave-" + m, { titel: `Geef uw inkomsten over ${maandNaam(m)} door`, voor: u.inwoner, handeling: U + "inkomsten-opgegeven", deadline: tijd.eindeDag(tijd.dagen(nu, 7)), toelichting: "Daarna betalen we uw uitkering over deze maand." }, nu),
    ]);
    const b = betaalMaand(zaak, u, m, oud, inkomen);
    const opdrachten = b.uit ? [opdracht(zaak, m, b.uit, `bijstand ${maandNaam(m)}`)] : [];
    // Vakantiegeld: in juni, over de maanden tot en met mei.
    const vakantie = m.endsWith("-06") ? vakantiegeld(zaak, m) : { commits: [], bedrag: 0 };
    if (vakantie.bedrag) opdrachten.push(opdracht(zaak, "vakantiegeld-" + m.slice(0, 4), vakantie.bedrag, "vakantiegeld bijstand"));
    return klaar([...b.commits, ...vakantie.commits, wijzig(zaak, { opdrachten }), verder]);
  }
  if (soort === "wijziging-gemeld") {
    return klaar([wijzig(zaak, { gemeldeWijziging: { ...d, op: nu } }), taak.open(zaak, "wijziging", { titel: `Verandering verwerken: ${d.soort} per ${tijd.leesbaar(d.per)}`, team: TEAM, handeling: U + "wijziging-verwerkt", deadline: tijd.eindeDag(tijd.werkdagen(nu, 10)) }, nu)]);
  }
  if (soort === "wijziging-verwerkt") {
    if (d.per < maandVan(u.ingang)) return weiger("Dat is voor de start van de uitkering.");
    const nuGeldig = situatieIn(u, d.per), leefvorm = d.leefvorm || nuGeldig.leefvorm;
    const nieuw = { per: d.per, leefvorm, ...(d.leefvorm || d.huisgenoten ? norm(leefvorm, d.huisgenoten) : { kostendelers: nuGeldig.kostendelers, norm: nuGeldig.norm, normInclusief: nuGeldig.normInclusief }), ...(d.vrijlating ? { vrijlating: d.vrijlating } : {}) };
    const situaties = [...u.situaties.filter((s) => s.per < d.per), nieuw];
    const h = herreken(zaak, { ...u, situaties }, betaaldeMaanden(zaak, d.per), {}, "verandering verwerkt", nu);
    return klaar([
      ...h.commits, wijzig(zaak, { situaties, telling: h.telling, opdrachten: h.opdrachten, gemeldeWijziging: null }), taak.klaar(zaak, "wijziging", nu),
      besluit(zaak, "wijziging-" + h.telling, u, i, { soort: "wijziging", motivering: d.motivering, bedrag: nieuw.norm, grondslag: "Participatiewet art. 54 lid 3" }),
    ]);
  }
  if (soort === "rekening-gewijzigd") {
    if (d.rekening === u.rekening) return weiger("Dit nummer gebruiken we al.");
    return klaar([wijzig(zaak, { nieuweRekening: d.rekening }), taak.open(zaak, "rekening", { titel: "Nieuw rekeningnummer controleren", team: TEAM, handeling: U + "rekening-gecontroleerd", deadline: tijd.eindeDag(tijd.werkdagen(nu, 5)) }, nu)]);
  }
  if (soort === "rekening-gecontroleerd") {
    if (!u.nieuweRekening) return weiger("Er is geen nieuw rekeningnummer.");
    return klaar([wijzig(zaak, { ...(d.akkoord ? { rekening: u.nieuweRekening } : {}), nieuweRekening: null }), taak.klaar(zaak, "rekening", nu)]);
  }
  if (soort === "opgeschort") {
    if (u.status === "opgeschort") return weiger("De uitkering is al opgeschort.");
    const tot = tijd.eindeDag(tijd.dagen(nu, d.dagen || 14));
    return klaar([
      wijzig(zaak, { status: "opgeschort", opschorting: { wat: d.wat, sinds: nu, herstelTot: tot } }), wekkers.zet(zaak, "herstel", tot),
      taak.open(zaak, "gegevens", { titel: "Lever gegevens aan, uw uitkering staat stil", voor: u.inwoner, handeling: U + "gegevens-aangeleverd", deadline: tot, prioriteit: "hoog" }, nu),
    ]);
  }
  if (soort === "gegevens-aangeleverd") {
    if (u.status !== "opgeschort") return weiger("Wij vroegen geen gegevens.");
    return klaar([
      wijzig(zaak, { opschorting: { ...u.opschorting, bijlagen: d.bijlagen, aangeleverd: nu } }), taak.klaar(zaak, "gegevens", nu), wekkers.annuleer(zaak, "herstel"),
      taak.open(zaak, "opheffen", { titel: "Gegevens bekijken en betaling hervatten", team: TEAM, handeling: U + "opschorting-opgeheven", deadline: tijd.eindeDag(tijd.werkdagen(nu, 3)), prioriteit: "hoog" }, nu),
    ]);
  }
  if (soort === "opschorting-opgeheven") {
    if (u.status !== "opgeschort") return weiger("De uitkering is niet opgeschort.");
    const vord = openVorderingen(zaak), commits = [], opdrachten = [];
    for (const m of query(P + "maand", `uitkering = '${zaak}' AND status = 'aangehouden'`).sort((a, b) => (a.maand < b.maand ? -1 : 1))) {
      const b = betaalMaand(zaak, u, m.maand, m, m.inkomen, { vorderingen: vord });
      commits.push(...b.commits);
      if (b.uit) opdrachten.push(opdracht(zaak, m.maand, b.uit, `bijstand ${maandNaam(m.maand)}`));
    }
    return klaar([...laatste(commits), wijzig(zaak, { status: "lopend", opschorting: null, opdrachten }), taak.klaar(zaak, "opheffen", nu), taak.vervalt(zaak, "gegevens"), wekkers.annuleer(zaak, "herstel")]);
  }
  if (soort === "maatregel-opgelegd") {
    if (!d.gehoord) return weiger("Laat de inwoner eerst reageren (Awb art. 4:8).");
    const van = plusMaand(maandVan(nu), 1), tot = plusMaand(van, d.maanden - 1), nr = u.maatregelen.length + 1;
    return klaar([
      wijzig(zaak, { maatregelen: [...u.maatregelen, { gedraging: d.gedraging, percentage: d.percentage, van, tot }] }),
      besluit(zaak, "maatregel-" + nr, u, i, { soort: "maatregel", motivering: d.motivering, grondslag: "Participatiewet art. 18 en de verordening" }),
    ]);
  }
  if (soort === "heronderzocht") {
    const nr = ((u.laatsteHeronderzoek || {}).nr || 0) + 1;
    return klaar([
      wijzig(zaak, { laatsteHeronderzoek: { nr, op: nu, uitkomst: d.uitkomst, door: i.actor.id } }), taak.klaar(zaak, "heronderzoek", nu),
      wekkers.zet(zaak, "heronderzoek-" + (nr + 1), tijd.maanden(nu, REGEL.heronderzoekMaanden)),
      d.uitkomst === "ongewijzigd" ? besluit(zaak, "heronderzoek-" + nr, u, i, { soort: "voortzetting", motivering: d.verslag, grondslag: "Participatiewet art. 53a" })
        : taak.open(zaak, "wijziging", { titel: `Vervolg op heronderzoek: ${d.uitkomst}`, team: TEAM, handeling: U + (d.uitkomst === "wijzigen" ? "wijziging-verwerkt" : "beeindigd") }, nu),
    ]);
  }
  if (soort === "beeindigd") {
    if (d.reden === "gegevens-niet-aangeleverd" && !(u.status === "opgeschort" && nu > u.opschorting.herstelTot)) return weiger("Eerst opschorten en de hersteltermijn afwachten (Participatiewet art. 54).");
    // `per` is de eerste maand zonder recht.
    const einde = plusMaand(d.per, -1), nieuw = { ...u, einde };
    if (einde < maandVan(u.ingang)) return weiger("Gebruik voor intrekken vanaf de start een terugvordering per maand.");
    const h = herreken(zaak, nieuw, betaaldeMaanden(zaak, d.per), {}, "geen recht meer", nu);
    // Vakantiegeld over maanden met recht wordt bij het einde betaald.
    const vak = vakantiegeld(zaak, d.per), opdrachten = [...h.opdrachten, ...(vak.bedrag ? [opdracht(zaak, "vakantiegeld-einde", vak.bedrag, "vakantiegeld bijstand")] : [])];
    return klaar([
      ...h.commits, ...vak.commits,
      wijzig(zaak, { status: "beeindigd", einde, redenEinde: d.reden, telling: h.telling, opdrachten, afgesloten: nu }),
      besluit(zaak, "einde", u, i, { soort: u.status === "opgeschort" ? "intrekking" : "beeindiging", motivering: d.motivering, grondslag: "Participatiewet art. 54" }),
      ...query("openevents.wekker", `zaak = '${zaak}' AND status = 'gepland'`).map((w) => wekkers.annuleer(zaak, w.naam)),
      ...["wijziging", "gegevens", "opheffen", "heronderzoek", "rekening"].map((x) => taak.vervalt(zaak, x)),
    ]);
  }
  return weiger(`Onbekende handeling ${i.handeling.type}.`);
}

// Een vordering kan in twee maanden worden geraakt: houd de laatste stand over.
const laatste = (commits) => [...new Map(commits.map((c) => [c.resourceId, c])).values()];

function vakantiegeld(zaak, voor) {
  const open = query(P + "maand", `uitkering = '${zaak}' AND status = 'betaald'`, { pageSize: 500 }).filter((m) => m.maand < voor && !m.vakantiegeldBetaald);
  return { bedrag: som(open, (m) => m.reservering), commits: open.map((m) => wijzig(m._meta.subject, { vakantiegeldBetaald: true })) };
}

function vorderingen(i, soort) {
  const id = i.handeling.subject, d = i.handeling.data || {}, v = i.stand, nu = i.nu;
  if (!v) return weiger("Deze vordering bestaat niet.");
  const zaak = v.uitkering, nr = id.split("/").pop();
  if (soort === "vastgesteld") {
    if (v.status !== "voorgenomen") return weiger(`Deze vordering is ${v.status}.`);
    if (d.bedrag > v.bedrag) return weiger("Meer terugvorderen dan er te veel is betaald kan niet.");
    const bedrag = d.terugvorderen ? d.bedrag || v.bedrag : 0;
    const u = stand(zaak), loopt = u && u.situaties && u.status !== "beeindigd";
    return klaar([
      wijzig(id, d.terugvorderen ? { status: "vastgesteld", bedrag, open: bedrag, motivering: d.motivering, ...(loopt ? {} : { betaling: `${id}/betaling` }) } : { status: "afgezien", open: 0, motivering: d.motivering }),
      taak.klaar(zaak, "vordering-" + nr, nu),
      ...(d.terugvorderen ? [besluit(zaak, "terugvordering-" + nr, v, i, { soort: "terugvordering", bedrag, motivering: d.motivering, grondslag: "Participatiewet art. 58" })] : []),
    ]);
  }
  if (soort === "beboet") {
    if (v.soort !== "terugvordering" || !["vastgesteld", "voldaan"].includes(v.status)) return weiger("Een boete kan alleen na een vastgestelde terugvordering.");
    if (v.verwijtbaarheid) return weiger("Over deze vordering is al een boete beoordeeld.");
    if (!d.gehoord) return weiger("Laat de inwoner eerst reageren.");
    if (d.verwijtbaarheid === "geen") return klaar([wijzig(id, { verwijtbaarheid: "geen" })]);
    if (d.verwijtbaarheid === "waarschuwing") return klaar([wijzig(id, { verwijtbaarheid: "waarschuwing" }), besluit(zaak, "boete-" + nr, v, i, { soort: "waarschuwing", motivering: d.motivering, grondslag: "Participatiewet art. 18a" })]);
    if (v.bedrag < REGEL.waarschuwingTot) return weiger(`Bij minder dan ${euro(REGEL.waarschuwingTot)} geeft u een waarschuwing. Kreeg deze persoon die al? Dat staat nog niet in deze module.`);
    const bedrag = Math.min(REGEL.boeteMaximum[d.verwijtbaarheid], Math.round(v.bedrag * REGEL.boete[d.verwijtbaarheid])), u = stand(zaak);
    return klaar([
      wijzig(id, { verwijtbaarheid: d.verwijtbaarheid }),
      maak(`${zaak}/vordering/boete-${nr}`, P + "vordering", { ...wie(v), uitkering: zaak, soort: "boete", bedrag, open: bedrag, reden: "inlichtingenplicht niet nagekomen", status: "vastgesteld", op: nu, ...(u.status === "beeindigd" ? { betaling: `${zaak}/vordering/boete-${nr}/betaling` } : {}) }),
      besluit(zaak, "boete-" + nr, v, i, { soort: "boete", bedrag, motivering: d.motivering, grondslag: "Participatiewet art. 18a" }),
    ]);
  }
  if (soort === "afgelost") {
    const open = Math.max(0, v.open - d.bedrag);
    return klaar([wijzig(id, { open, ...(open ? {} : { status: "voldaan" }) })]);
  }
  return weiger(`Onbekende handeling ${i.handeling.type}.`);
}

// ---------- reageer ----------

function reageer(i) {
  const e = i.event, x = i.stand, nu = i.nu, id = e.subject;
  if (!x) return null;
  if (e.type === "nl.vng.betalingen.betaling.voldaan") {
    const b = stand(id) && stand(id).zaak ? stand(id) : x, v = id.replace(/\/betaling$/, "");
    return /\/vordering\/[^/]+\/betaling$/.test(id) ? { handelingen: [{ type: V + "afgelost", subject: v, data: { bedrag: b.bedrag } }] } : null;
  }
  const uit = [];
  // Berichten zijn breder leesbaar dan het dossier: daarom staan er geen bedragen of redenen in.
  const naar = (sleutel, onderwerp, tekst, aan) => uit.push(verstuur(id, sleutel, aan || x.inwoner, onderwerp, tekst, nu));
  // Uitbetalen. Het rekeningnummer komt uit de uitkering, dus nooit een ongecontroleerd nummer.
  const betaal = (zaak, u) => (u.opdrachten || []).filter((o) => !bestaat(o.id)).forEach((o) => uit.push({
    type: "nl.vng.uitbetalingen.uitbetaling.gevraagd", subject: o.id, data: { zaak, aan: u.inwoner, bedrag: o.bedrag, omschrijving: o.omschrijving, rekening: u.rekening, binnenDagen: 3 } }));

  if (e.type.startsWith(Q)) {
    const soort = soortVan(e.type, Q), bezwaar = "\n\nNiet eens? U kunt binnen zes weken bezwaar maken.";
    betaal(id, x);
    if (soort === "gemeld") naar("gemeld", "We hebben uw melding ontvangen", x.zoektermijnTot
      ? `Zoek eerst vier weken naar werk of een opleiding. Bewaar wat u doet. Vanaf ${tijd.leesbaar(x.zoektermijnTot)} kunt u aanvragen. Kunt u niet zo lang wachten? Bel ons, dan kijken we wat er wel kan.`
      : `Vul nu de aanvraag in. Uw melding van ${tijd.leesbaar(x.gemeld)} telt als start.`);
    if (soort.startsWith("zoektermijn-")) naar("aanvragen", "U kunt nu aanvragen", "Vul de aanvraag in. De dag van uw melding telt als start.");
    if (soort === "ingediend") naar("ingediend", "We hebben uw aanvraag ontvangen", `U hoort voor ${tijd.leesbaar(x.beslisTot)} van ons. Duurt het langer dan vier weken, dan krijgt u een voorschot. U hoeft dat niet te vragen.`);
    if (soort === "aanvulling-gevraagd") naar("aanvullen-" + tijd.datum(nu), "We hebben nog iets van u nodig", `Lees in uw dossier wat u nog moet sturen. Doe dit voor ${tijd.leesbaar(x.herstelTot)}. Lukt het niet? Bel ons.`);
    if (soort === "voorschot-verstrekt") naar("voorschot-" + x.voorschotten.length, "U krijgt een voorschot", "We hebben meer tijd nodig. Daarom krijgt u alvast een deel. We trekken dit later van uw uitkering af. Krijgt u geen uitkering, dan moet u het terugbetalen.");
    if (soort === "getoetst" && x.status === "toegekend") {
      naar("besluit", "U krijgt een uitkering", `Uw geld komt rond de 25e van elke maand. Het besluit staat in uw dossier. Verandert er iets? Geef het meteen door.${bezwaar}`);
      const u = stand(x.uitkering); if (u) betaal(x.uitkering, u);
    }
    if (soort === "getoetst" && x.status === "afgewezen") naar("besluit", "U krijgt geen uitkering", `Waarom niet, leest u in het besluit in uw dossier.${bezwaar}`);
    if (soort === "buiten-behandeling") naar("besluit", "We stoppen met uw aanvraag", `We misten gegevens. U kunt opnieuw aanvragen.${bezwaar}`);
  }
  if (e.type.startsWith(U)) {
    const soort = soortVan(e.type, U);
    betaal(id, x);
    if (soort === "maand-berekend") {
      const m = stand(maandId(id, e.data && e.data.maand ? e.data.maand : maandVan(nu)));
      if (m && m.status === "wacht-op-opgave") naar("opgave-" + m.maand, "Geef uw inkomsten door", "Daarna betalen we uw uitkering over deze maand.");
    }
    if (soort === "rekening-gewijzigd") naar("rekening-" + nu, "Uw rekeningnummer is veranderd", "Heeft u dit niet zelf gedaan? Bel ons meteen. We controleren het nummer voordat we het gebruiken.");
    if (soort === "opgeschort") naar("opgeschort-" + nu, "Uw uitkering staat tijdelijk stil", `We missen gegevens. Lees in uw dossier welke. Stuur ze voor ${tijd.leesbaar(x.opschorting.herstelTot)}, dan betalen we alles alsnog.`);
    if (soort === "opschorting-opgeheven") naar("hervat-" + nu, "Uw uitkering loopt weer", "Wat we nog niet hadden betaald, krijgt u nu.");
    if (["maatregel-opgelegd", "wijziging-verwerkt"].includes(soort)) naar(soort + "-" + nu, "Er is een besluit over uw uitkering", "Lees het besluit in uw dossier. Niet eens? U kunt binnen zes weken bezwaar maken.");
    if (soort === "beeindigd") naar("einde", "Uw uitkering stopt", "Lees het besluit in uw dossier. Vakantiegeld dat u nog krijgt, maken we over. Niet eens? U kunt binnen zes weken bezwaar maken.");
  }
  if (e.type === V + "beboet" && ["waarschuwing", "geen"].includes(x.verwijtbaarheid)) return x.verwijtbaarheid === "geen" ? null
    : { handelingen: [verstuur(x.uitkering, "waarschuwing-" + id.split("/").pop(), x.inwoner, "U krijgt een waarschuwing", "Geef veranderingen altijd meteen door. Lees het besluit in uw dossier.", nu)] };
  if (e.type.startsWith(V) && x.status === "vastgesteld" && !e.type.endsWith(".afgelost")) {
    const nr = id.split("/").pop(), zaak = x.uitkering;
    const wegen = e.type.endsWith(".beboet") ? stand(`${zaak}/vordering/boete-${nr}`) : x;
    const vid = e.type.endsWith(".beboet") ? `${zaak}/vordering/boete-${nr}` : id;
    if (!wegen) return null;
    uit.push(verstuur(zaak, "vordering-" + vid.split("/").pop(), x.inwoner, "Er is een besluit over een bedrag dat u moet betalen",
      wegen.betaling ? "Lees het besluit in uw dossier. Kunt u niet in een keer betalen? Bel ons voor een regeling." : "We houden elke maand een klein deel in op uw uitkering. Lees het besluit in uw dossier. Niet eens? U kunt binnen zes weken bezwaar maken.", nu));
    if (wegen.betaling) uit.push({ type: "nl.vng.betalingen.betaling.gevraagd", subject: wegen.betaling, data: { zaak, voor: x.inwoner, bedrag: wegen.bedrag, omschrijving: "terugbetaling aan de gemeente", termijnDagen: 42 } });
  }
  return uit.length ? { handelingen: uit } : null;
}

function wekker(i) {
  const w = i.wekker, x = i.stand, zaak = w.zaak, nu = i.nu;
  if (!x) return null;
  const doe = (type, data) => ({ handelingen: [{ type, subject: zaak, data: data || {} }] });
  const meld = (sleutel, onderwerp, tekst) => ({ handelingen: [verstuur(zaak, sleutel, "team:" + TEAM, onderwerp, tekst, nu)] });
  if (w.naam === "zoektermijn" && x.status === "zoektermijn") return doe(Q + "zoektermijn-voorbij");
  if (w.naam.startsWith("voorschot-")) {
    if (["ingediend", "toetsen"].includes(x.status) && x.vermogen <= REGEL.vermogen[x.leefvorm] && x.inkomen < norm(x.leefvorm, x.huisgenoten).norm) return doe(Q + "voorschot-verstrekt");
    return x.status === "onvolledig" ? meld(w.naam, "Voorschot beoordelen", "Vier weken voorbij en de aanvraag is onvolledig. Kan de inwoner daar iets aan doen? Zo niet, verstrek een voorschot.") : null;
  }
  if (w.naam === "aanvullen" && x.status === "onvolledig") return meld("aanvulling-uit", "Gegevens niet ontvangen", "Bel de inwoner voordat u de aanvraag buiten behandeling laat.");
  if (w.naam === "beslissen" && !DICHT.includes(x.status)) return meld("beslistermijn", "Beslistermijn verstreken", "Er is nog geen besluit op deze aanvraag.");
  if (w.naam.startsWith("maand-")) return doe(U + "maand-berekend", { maand: w.naam.slice(6) });
  if (w.naam === "herstel" && x.status === "opgeschort") return meld("herstel-voorbij-" + tijd.datum(nu), "Hersteltermijn voorbij", "Neem contact op en besluit daarna over de uitkering.");
  if (w.naam.startsWith("heronderzoek-")) return { handelingen: [taak.handeling(taak.open(zaak, "heronderzoek", { titel: "Heronderzoek uitkering", team: TEAM, handeling: U + "heronderzocht", deadline: tijd.eindeDag(tijd.weken(nu, 6)) }, nu))] };
  return null;
}

function mogelijk(i) {
  const x = i.stand;
  if (!x) return [Q + "gemeld"];
  if (x.soort && x.open != null) return x.status === "voorgenomen" ? [V + "vastgesteld"] : x.soort === "terugvordering" && !x.verwijtbaarheid && x.status !== "afgezien" ? [V + "beboet"] : [];
  if (x.situaties) {
    if (x.status === "beeindigd") return [U + "inkomsten-opgegeven"];
    const altijd = ["inkomsten-opgegeven", "wijziging-gemeld", "wijziging-verwerkt", "rekening-gewijzigd", "maatregel-opgelegd", "heronderzocht", "beeindigd"];
    return [...altijd, ...(x.nieuweRekening ? ["rekening-gecontroleerd"] : []), ...(x.status === "opgeschort" ? ["gegevens-aangeleverd", "opschorting-opgeheven"] : ["opgeschort"])].map((s) => U + s);
  }
  if (!x.gemeld) return [];
  return ({
    zoektermijn: ["zoektermijn-vervallen", "ingetrokken"], gemeld: ["ingediend", "ingetrokken"],
    ingediend: [...(x.partnerAkkoord === false ? ["medeondertekend"] : []), "voorgesteld", "aanvulling-gevraagd", "voorschot-verstrekt", "ingetrokken"],
    onvolledig: ["aangevuld", "buiten-behandeling", "ingetrokken"], toetsen: ["getoetst", "ingetrokken"],
  }[x.status] || []).map((s) => Q + s);
}

function vraag(i) {
  const d = i.data || {};
  if (i.vraag !== "berekening") return { fout: "Onbekende vraag." };
  const n = norm(d.leefvorm, d.huisgenoten), grens = REGEL.vermogen[d.leefvorm];
  if ((d.vermogen || 0) > grens) return { recht: false, reden: `Uw vermogen is hoger dan ${euro(grens)}.`, vermogensgrens: grens };
  const bedrag = Math.max(0, n.norm - (d.inkomen || 0));
  return { recht: bedrag > 0, ...n, perMaand: bedrag, vakantiegeldPerMaand: Math.round(bedrag * (n.normInclusief / n.norm - 1)), vermogensgrens: grens, normenPer: "2026-07-01", geenGarantie: true };
}
