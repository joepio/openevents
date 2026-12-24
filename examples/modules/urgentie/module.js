// Urgentie voor een sociale huurwoning (Huisvestingswet en huisvestingsverordening).
//
// Eerst de wijzer: heeft aanvragen zin? Dan aanvraag met leges, intakegesprek, advies van de
// urgentiecommissie en een besluit door iemand anders. Acht weken, een keer vier erbij; vraagt
// de gemeente om gegevens, dan staat de termijn stil. Een verklaring geldt zesentwintig weken
// voor een zo sober mogelijk zoekprofiel en kan een keer langer, tot tweeenvijftig weken. Wie
// een passende woning weigert, kan de urgentie verliezen.
//
// Na geweld is het dossier afgeschermd: geen leges, niet zichtbaar voor het KCC en nooit te zien
// voor een corporatie, ook niet met toestemming.
//
// Regels: huisvestingsverordening Uithoorn 2026 (CVDR759108); proces: uitvraag Holland Rijnland
// (TenderNed 425958). VOORBEELDWAARDEN: leges, inkomensgrens, jaren in de regio.

const P = "nl.vng.urgentie.", Z = P + "aanvraag", V = P + "verklaring", TEAM = "wonen";
const z = (s) => Z + "." + s, v_ = (s) => V + "." + s;
const REGEL = { leges: 7500, weken: 8, verlengWeken: 4, geldigWeken: 26, maxWeken: 52, inkomen: 5200000, jarenHier: 2, reactiesPerMaand: 2, waarschuwDagen: 28 };
const DICHT = ["toegekend", "afgewezen", "ingetrokken", "buiten-behandeling"];
// Voor deze groepen gelden de eis van binding met de regio en de eigen schuld niet.
const VOORRANG = ["mantelzorg", "geweld", "statushouder", "uitstroom"];

function wijzer(d) {
  const nee = [];
  if (!VOORRANG.includes(d.categorie) && d.woontHier < REGEL.jarenHier) nee.push(`U woont korter dan ${REGEL.jarenHier} jaar in de regio.`);
  if (d.inkomen > REGEL.inkomen) nee.push("Uw inkomen is te hoog voor een sociale huurwoning.");
  if (d.zelfOplossen) nee.push("U kunt het probleem zelf oplossen, bijvoorbeeld met een kamer of een andere regio.");
  if (d.zelfVeroorzaakt && d.categorie !== "geweld") nee.push("Het probleem ontstond door een eigen keuze.");
  return { kansrijk: !nee.length, waarom: nee, leges: d.categorie === "geweld" ? 0 : REGEL.leges, let_op: d.categorie === "geweld" ? "Bent u in gevaar? Bel 112. Veilig Thuis is dag en nacht bereikbaar op 0800 2000." : "U mag altijd aanvragen, ook als dit advies nee is." };
}
const start = (zaak, nu, tot) => [taak.open(zaak, "intake", { titel: "Intakegesprek voeren", team: TEAM, handeling: z("intake-gedaan"), deadline: tijd.eindeDag(tijd.weken(nu, 3)) }, nu), wekkers.zet(zaak, "termijn", tijd.dagen(tot, -7))];

function verwerk(i) { return i.handeling.type.startsWith(V + ".") ? verklaring(i) : aanvraag(i); }

function aanvraag(i) {
  const e = i.handeling, d = e.data || {}, a = i.stand, nu = i.nu, zaak = e.subject, soort = soortVan(e.type, Z + ".");
  if (soort === "ingediend") {
    if (a) return weiger("Deze aanvraag bestaat al.");
    if (query(Z, `aanvrager = '${i.actor.id}'`).some((x) => !DICHT.includes(x.status))) return weiger("U heeft al een aanvraag lopen.");
    const { categorie, situatie, huishouden, toestemmingDelen, ...antwoorden } = d, geheim = categorie === "geweld", tot = tijd.eindeDag(tijd.termijn(tijd.weken(nu, REGEL.weken)));
    return klaar([
      maak(zaak, Z, { nummer: { $counter: "UR-{jaar}-{n:4}" }, aanvrager: i.actor.id, categorie, geheim, situatie, huishouden, toestemmingDelen: !geheim && toestemmingDelen, antwoorden: { ...antwoorden, wijzer: wijzer(d) }, ingediend: nu, beslisTot: tot, status: geheim ? "in-behandeling" : "wacht-op-betaling", team: TEAM }),
      ...(geheim ? start(zaak, nu, tot) : [])]);
  }
  if (!a) return weiger("Deze aanvraag bestaat niet.");
  if (DICHT.includes(a.status)) return weiger("Deze aanvraag is afgesloten.");
  const dicht = [...["intake", "advies", "besluiten", "aanvullen"].map((t) => taak.vervalt(zaak, t)), ...["termijn", "herstel"].map((w) => wekkers.annuleer(zaak, w))];
  if (soort === "betaald") {
    if (a.status !== "wacht-op-betaling") return weiger("De leges zijn al betaald.");
    const tot = tijd.eindeDag(tijd.termijn(tijd.weken(nu, REGEL.weken)));
    return klaar([wijzig(zaak, { status: "in-behandeling", beslisTot: tot }), ...start(zaak, nu, tot)]);
  }
  if (soort === "vervallen") return klaar([...dicht, wijzig(zaak, { status: "buiten-behandeling", afgesloten: nu })]);
  if (soort === "ingetrokken") return klaar([...dicht, wijzig(zaak, { status: "ingetrokken", afgesloten: nu })]);
  if (a.status === "wacht-op-betaling") return weiger("De leges zijn nog niet betaald.");
  if (soort === "aanvulling-gevraagd") {
    if (a.status === "onvolledig") return weiger("We wachten al op gegevens.");
    // De termijn staat stil: bewaar hoeveel dagen er over zijn.
    const hersteldVoor = tijd.eindeDag(tijd.weken(nu, 2));
    return klaar([wijzig(zaak, { status: "onvolledig", gevraagd: d.wat, restDagen: tijd.verschilDagen(nu, a.beslisTot) }), wekkers.annuleer(zaak, "termijn"), wekkers.zet(zaak, "herstel", hersteldVoor),
      taak.open(zaak, "aanvullen", { titel: "Vul uw aanvraag aan", toelichting: d.wat, voor: a.aanvrager, handeling: z("aangevuld"), deadline: hersteldVoor }, nu)]);
  }
  if (soort === "aangevuld") {
    if (a.status !== "onvolledig") return weiger("We hebben niets gevraagd.");
    const tot = tijd.eindeDag(tijd.dagen(nu, a.restDagen));
    return klaar([wijzig(zaak, { status: "in-behandeling", situatie: `${a.situatie}\n\nAanvulling: ${d.toelichting}`, beslisTot: tot, restDagen: null, gevraagd: null }), taak.klaar(zaak, "aanvullen", nu), wekkers.annuleer(zaak, "herstel"), wekkers.zet(zaak, "termijn", tijd.dagen(tot, -7))]);
  }
  if (a.status === "onvolledig") return weiger("We wachten op gegevens van de aanvrager.");
  if (soort === "termijn-verlengd") {
    if (a.verlengd) return weiger("De termijn is al een keer verlengd.");
    return klaar([wijzig(zaak, { verlengd: true, beslisTot: tijd.eindeDag(tijd.weken(a.beslisTot, REGEL.verlengWeken)) })]);
  }
  if (soort === "intake-gedaan") return klaar([wijzig(zaak, { status: "advies", behandelaar: i.actor.id, intake: { verslag: d.verslag, noodzaak: d.noodzaak, voorstel: d.voorstel, op: nu } }), taak.klaar(zaak, "intake", nu),
    taak.open(zaak, "advies", { titel: "Advies geven over urgentie", team: "urgentiecommissie", handeling: z("geadviseerd"), deadline: tijd.eindeDag(tijd.weken(nu, 2)) }, nu)]);
  if (soort === "geadviseerd") {
    if (a.status !== "advies") return weiger("Er is nog geen intakegesprek geweest.");
    return klaar([wijzig(zaak, { advies: { advies: d.advies, motivering: d.motivering, op: nu } }), taak.klaar(zaak, "advies", nu), taak.open(zaak, "besluiten", { titel: "Beslissen over urgentie", team: TEAM, handeling: z("besloten"), deadline: a.beslisTot }, nu)]);
  }
  if (soort === "besloten") {
    if (!a.advies) return weiger("Het advies van de commissie ontbreekt nog.");
    if (a.behandelaar === i.actor.id) return weiger("Wie het gesprek voerde, beslist niet zelf.");
    if (d.toekennen && !a.antwoorden.wijzer.kansrijk && !d.hardheid) return weiger(`Er is een grond om te weigeren: ${a.antwoorden.wijzer.waarom[0]} Leg uit waarom u de hardheidsclausule toepast.`);
    const b = { toekennen: d.toekennen, motivering: d.motivering, ...(d.hardheid ? { hardheid: d.hardheid } : {}), afwijkendVanAdvies: (a.advies.advies === "toekennen") !== d.toekennen, op: nu, opTijd: nu <= a.beslisTot };
    const af = [taak.klaar(zaak, "besluiten", nu), wekkers.annuleer(zaak, "termijn"), wijzig(zaak, { status: d.toekennen ? "toegekend" : "afgewezen", besluit: b, afgesloten: nu })];
    if (!d.toekennen) return klaar(af);
    const tot = tijd.eindeDag(tijd.weken(nu, REGEL.geldigWeken));
    return klaar([...af,
      maak(`${zaak}/verklaring`, V, { zaak, aanvrager: a.aanvrager, nummer: { $counter: "UV-{jaar}-{n:4}" }, zoekprofiel: { woningtype: d.woningtype || "appartement", kamers: d.kamers || Math.max(2, a.huishouden), wijken: d.wijken || [], regio: "hele regio" }, van: nu, tot, uiterlijk: tijd.eindeDag(tijd.weken(nu, REGEL.maxWeken)), weigeringen: [], reacties: 0, delen: a.toestemmingDelen, status: "geldig" }),
      wekkers.zet(zaak, "bijna-voorbij", tijd.dagen(tot, -REGEL.waarschuwDagen)), wekkers.zet(zaak, "voorbij", tot)]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function verklaring(i) {
  const e = i.handeling, d = e.data || {}, v = i.stand, nu = i.nu, id = e.subject, soort = soortVan(e.type, V + ".");
  if (!v) return weiger("Deze verklaring bestaat niet.");
  if (!["geldig", "verlengd"].includes(v.status)) return weiger("Deze verklaring geldt niet meer.");
  const uit = (status, reden) => klaar([wijzig(id, { status, afgesloten: nu, ...(reden ? { reden } : {}) }), ...["bijna-voorbij", "voorbij", "voorbij-2"].map((w) => wekkers.annuleer(v.zaak, w)), ...["verlengen", "geweigerd"].map((t) => taak.vervalt(v.zaak, t))]);
  if (soort === "woning-aangeboden") {
    if (d.uitkomst === "geaccepteerd") return uit("gehuisvest");
    if (!d.reden) return weiger("Schrijf op waarom de woning is geweigerd.");
    return klaar([wijzig(id, { weigeringen: [...v.weigeringen, { woning: d.woning, passend: d.passend, reden: d.reden, op: nu }] }),
      d.passend ? taak.open(v.zaak, "geweigerd", { titel: "Passende woning geweigerd: moet de urgentie stoppen?", team: TEAM, handeling: v_("ingetrokken"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 5)) }, nu) : null]);
  }
  if (soort === "verlenging-gevraagd") {
    if (v.status === "verlengd") return weiger("De verklaring is al een keer verlengd.");
    return klaar([wijzig(id, { reacties: d.reacties }), taak.open(v.zaak, "verlengen", { titel: "Beslissen over verlenging", toelichting: `${d.reacties} reacties op woningen, ${v.weigeringen.length} geweigerd.`, team: TEAM, handeling: v_("verlenging-besloten"), deadline: v.tot }, nu)]);
  }
  if (soort === "verlenging-besloten") {
    if (v.status === "verlengd") return weiger("De verklaring is al een keer verlengd.");
    if (d.verlengen && v.weigeringen.some((w) => w.passend)) return weiger("Er is een passende woning geweigerd. Verlengen kan dan niet.");
    return d.verlengen ? klaar([wijzig(id, { status: "verlengd", tot: v.uiterlijk }), taak.klaar(v.zaak, "verlengen", nu), wekkers.annuleer(v.zaak, "voorbij"), wekkers.zet(v.zaak, "voorbij-2", v.uiterlijk)]) : klaar([taak.klaar(v.zaak, "verlengen", nu), wijzig(id, { reden: d.motivering })]);
  }
  if (soort === "ingetrokken") return uit("ingetrokken", d.motivering);
  if (soort === "vervallen") return uit("vervallen");
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const e = i.event, s = i.stand, nu = i.nu;
  if (!s) return null;
  if (e.type.startsWith("nl.vng.betalingen.")) {
    const a = s.zaak && stand(s.zaak);
    if (!a || a._meta.type !== Z || a.status !== "wacht-op-betaling") return null;
    return { handelingen: [{ type: z(e.type.endsWith(".voldaan") ? "betaald" : "vervallen"), subject: s.zaak, data: {} }] };
  }
  const zaak = s.zaak || e.subject, naar = (k, o, t, x) => ({ handelingen: [verstuur(zaak, k, s.aanvrager, o, t, nu), ...(x || [])] });
  if (e.type === z("ingediend")) {
    if (s.geheim) return naar("ontvangen", "We hebben uw aanvraag", "We bellen u op een veilig moment. Alleen het team wonen en de commissie zien uw dossier.");
    return naar("betalen", "Betaal om uw aanvraag te versturen", `De aanvraag kost ${euro(REGEL.leges)}. U betaalt ook als u geen urgentie krijgt.`, [{ type: "nl.vng.betalingen.betaling.gevraagd", subject: `${zaak}/betaling/leges`, data: { zaak, voor: s.aanvrager, bedrag: REGEL.leges, omschrijving: "leges urgentie", termijnDagen: 14 } }]);
  }
  if (e.type === z("betaald")) return naar("ontvangen", "We hebben uw aanvraag", `We nodigen u uit voor een gesprek. U hoort voor ${tijd.leesbaar(s.beslisTot)} of u urgentie krijgt.`);
  if (e.type === z("aanvulling-gevraagd")) return naar("aanvullen", "We missen nog iets", s.gevraagd);
  if (e.type === z("besloten")) return naar("besluit", s.status === "toegekend" ? "U krijgt urgentie" : "U krijgt geen urgentie", `${s.besluit.motivering}${s.status === "toegekend" ? ` Uw verklaring geldt ${REGEL.geldigWeken} weken. Reageer zelf op woningen. Weigert u een passende woning, dan kan de urgentie stoppen.` : ""} Niet eens? Maak binnen zes weken bezwaar.`);
  if (e.type === v_("verlenging-besloten")) return naar("verlenging", s.status === "verlengd" ? "Uw urgentie duurt langer" : "Uw urgentie duurt niet langer", `Uw verklaring geldt tot ${tijd.leesbaar(s.tot)}.`);
  if (e.type === v_("ingetrokken")) return naar("ingetrokken", "Uw urgentie stopt", `${s.reden} Niet eens? Maak binnen zes weken bezwaar.`);
  return null;
}

function wekker(i) {
  const w = i.wekker, a = i.stand, nu = i.nu, v = stand(`${w.zaak}/verklaring`);
  if (!a) return null;
  if (w.naam.startsWith("voorbij")) return v && ["geldig", "verlengd"].includes(v.status) && nu >= v.tot ? { handelingen: [{ type: v_("vervallen"), subject: v._meta.subject, data: {} }] } : null;
  if (w.naam === "bijna-voorbij") return v && v.status === "geldig" ? { handelingen: [verstuur(w.zaak, "bijna-voorbij", a.aanvrager, "Uw urgentie loopt bijna af", `Uw verklaring geldt tot ${tijd.leesbaar(v.tot)}. Nog geen woning? Vraag verlenging. We kijken dan hoe vaak u reageerde.`, nu)] } : null;
  if (DICHT.includes(a.status)) return null;
  return { handelingen: [verstuur(w.zaak, w.naam, a.behandelaar || "team:" + TEAM, w.naam === "herstel" ? "Aanvulling niet ontvangen" : "Nog een week voor een besluit", `${a.nummer}: ${w.naam === "herstel" ? "bel de aanvrager." : `beslis voor ${tijd.leesbaar(a.beslisTot)}.`}`, nu)] };
}

function mogelijk(i) {
  const s = i.stand;
  if (!s) return [z("ingediend")];
  if (s._meta && s._meta.type === V) return ["geldig", "verlengd"].includes(s.status) ? ["woning-aangeboden", "ingetrokken", ...(s.status === "geldig" ? ["verlenging-gevraagd", "verlenging-besloten"] : [])].map(v_) : [];
  if (!s.categorie || DICHT.includes(s.status)) return [];
  const bezig = ["aanvulling-gevraagd", ...(s.verlengd ? [] : ["termijn-verlengd"])];
  return ["ingetrokken", ...({ "in-behandeling": [...bezig, "intake-gedaan"], onvolledig: ["aangevuld"], advies: [...bezig, s.advies ? "besloten" : "geadviseerd"] }[s.status] || [])].map(z);
}

function vraag(i) {
  return i.vraag === "wijzer" ? wijzer(i.data) : { fout: "Onbekende vraag." };
}
