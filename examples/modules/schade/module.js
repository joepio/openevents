// Schade door de gemeente: aansprakelijk stellen, onderzoek, voorstel, uitbetaling.
//
// De inwoner vertelt wat er gebeurde, waar, en waarom de gemeente verantwoordelijk is. De module
// zoekt zelf de meldingen openbare ruimte die er al waren op die plek: wist de gemeente van het
// gat in de weg? De beheerder van de plek legt de feiten vast. Letsel en schade boven het eigen
// risico gaan naar de verzekeraar; de rest handelt de gemeente zelf af. Omzetschade door
// werkzaamheden is geen fout van de gemeente maar nadeelcompensatie, en krijgt een andere route.
//
// Bronnen: denhaag.nl over schade; uitvraag aansprakelijkheidsverzekering (TenderNed 444196) voor
// het eigen risico. TE VERIFIEREN: BW art. 6:162, 6:174 en 3:310.

const Z = "nl.vng.schade.claim", MELDING = "nl.vng.openbareruimte.melding", TEAM = "schade";
const z = (s) => Z + "." + s;
const REGEL = { verjaringJaren: 5, eigenRisico: 250000, reactieWeken: 12, straalMeter: 50, terugMaanden: 6, onderzoekWerkdagen: 10 };
const DICHT = ["uitbetaald", "afgewezen", "doorverwezen", "ingetrokken"];
const TAKEN = ["beoordelen", "onderzoeken", "aanvullen", "verzekeraar", "reageren"];
const sluit = (id, status, nu, extra) => [...TAKEN.map((t) => taak.vervalt(id, t)), wekkers.annuleer(id, "termijn"), wijzig(id, { status, afgesloten: nu, ...(extra || {}) })];

// Meldingen van voor de schade, dicht bij de plek. Alleen wat voor de beoordeling telt: geen melder.
function bekend(d) {
  if (d.lon == null || d.lat == null) return [];
  const g = 0.001, vak = (v, op, w) => ({ op, args: [{ property: v }, w] });
  try {
    return query(MELDING, { op: "and", args: [vak("lon", ">=", d.lon - g), vak("lon", "<=", d.lon + g), vak("lat", ">=", d.lat - g), vak("lat", "<=", d.lat + g)] }, { pageSize: 200 })
      .filter((m) => m.gemeld < d.schadeOp && m.gemeld > tijd.maanden(d.schadeOp, -REGEL.terugMaanden) && afstand([m.lon, m.lat], [d.lon, d.lat]) <= REGEL.straalMeter)
      .map((m) => ({ melding: m._meta.subject, categorie: m.categorie, gemeld: m.gemeld, status: m.status, dagenBekend: tijd.verschilDagen(m.gemeld, d.schadeOp), ...(m.afgehandeld ? { afgehandeld: m.afgehandeld } : {}) }));
  } catch (_) { return []; } // de module openbareruimte staat uit
}

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, c = i.stand, nu = i.nu, id = e.subject, soort = soortVan(e.type, Z + ".");
  if (soort === "ingediend") {
    if (c) return weiger("Deze claim bestaat al.");
    if (d.schadeOp > nu) return weiger("De datum ligt in de toekomst.");
    if (tijd.jaren(d.schadeOp, REGEL.verjaringJaren) < nu) return weiger("De schade is langer dan vijf jaar geleden. Een claim is dan meestal verjaard. Bel ons als u er eerder over schreef.");
    const basis = { ...d, bewijs: d.bewijs || [], nummer: { $counter: "SC-{jaar}-{n:4}" }, inwoner: i.actor.id, ingediend: nu, team: TEAM };
    if (d.soort === "omzet") return klaar([maak(id, Z, { ...basis, status: "doorverwezen", afgesloten: nu })]);
    const voor = tijd.eindeDag(tijd.weken(nu, REGEL.reactieWeken));
    return klaar([maak(id, Z, { ...basis, bekend: bekend(d), reactieVoor: voor, route: "zelf", status: "ingediend" }), taak.open(id, "beoordelen", { titel: `Schadeclaim beoordelen: ${d.plek}`, team: TEAM, handeling: z("onderzoek-gevraagd"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 5)) }, nu), wekkers.zet(id, "termijn", tijd.dagen(voor, -14))]);
  }
  if (!c) return weiger("Deze claim bestaat niet.");
  if (DICHT.includes(c.status)) return weiger("Deze claim is afgesloten.");
  const beoordelen = (handeling, titel) => taak.open(id, "beoordelen", { titel, team: TEAM, handeling: z(handeling), deadline: tijd.eindeDag(tijd.werkdagen(nu, 10)) }, nu);
  if (soort === "ingetrokken") return klaar(sluit(id, "ingetrokken", nu));
  if (soort === "gegevens-gevraagd") return klaar([wijzig(id, { status: "onvolledig", gevraagd: d.wat }), taak.open(id, "aanvullen", { titel: "Stuur bewijs van uw schade", toelichting: d.wat, voor: c.inwoner, handeling: z("aangevuld"), deadline: tijd.eindeDag(tijd.weken(nu, 4)) }, nu)]);
  if (soort === "aangevuld") return klaar([wijzig(id, { bewijs: [...c.bewijs, ...d.bewijs], ...(d.toelichting ? { omschrijving: `${c.omschrijving}\n\nAanvulling: ${d.toelichting}` } : {}), ...(c.status === "onvolledig" ? { status: c.onderzoek ? "onderzoek" : "ingediend", gevraagd: null } : {}) }), taak.klaar(id, "aanvullen", nu)]);
  if (soort === "onderzoek-gevraagd") return klaar([wijzig(id, { status: "onderzoek", beheerder: d.team, behandelaar: i.actor.id }), taak.klaar(id, "beoordelen", nu), taak.open(id, "onderzoeken", { titel: `Wat was er aan de hand bij ${c.plek}?`, team: d.team, handeling: z("onderzocht"), deadline: tijd.eindeDag(tijd.werkdagen(nu, REGEL.onderzoekWerkdagen)) }, nu)]);
  if (soort === "onderzocht") return klaar([wijzig(id, { onderzoek: { gebrek: d.gebrek, bevindingen: d.bevindingen, ...(d.laatsteInspectie ? { laatsteInspectie: d.laatsteInspectie } : {}), op: nu } }), taak.klaar(id, "onderzoeken", nu), beoordelen(c.soort === "letsel" || c.bedrag > REGEL.eigenRisico ? "verzekeraar-gevraagd" : "voorstel-gedaan", "Standpunt bepalen over de schade")]);
  if (soort === "verzekeraar-gevraagd") {
    if (!c.onderzoek) return weiger("Leg eerst de feiten van de plek vast.");
    return klaar([wijzig(id, { route: "verzekeraar", verzekeraar: { polis: d.polis, gevraagd: nu } }), taak.klaar(id, "beoordelen", nu), taak.open(id, "verzekeraar", { titel: "Wacht op de verzekeraar", team: TEAM, toelichting: "De verzekeraar beoordeelt de claim.", deadline: tijd.eindeDag(tijd.weken(nu, 6)) }, nu)]);
  }
  if (soort === "verzekeraar-geantwoord") return klaar([wijzig(id, { verzekeraar: { ...c.verzekeraar, aansprakelijk: d.aansprakelijk, ...(d.bedrag ? { bedrag: d.bedrag } : {}), motivering: d.motivering, op: nu } }), taak.klaar(id, "verzekeraar", nu), beoordelen("voorstel-gedaan", "Oordeel van de verzekeraar doorgeven")]);
  if (soort === "voorstel-gedaan") {
    if (!c.onderzoek) return weiger("Leg eerst de feiten van de plek vast.");
    const ver = c.verzekeraar || {};
    if ((c.soort === "letsel" || c.bedrag > REGEL.eigenRisico) && ver.aansprakelijk == null) return weiger(`Letsel en schade boven ${euro(REGEL.eigenRisico)} beoordeelt de verzekeraar eerst.`);
    if (d.aansprakelijk && !d.bedrag) return weiger("Noem het bedrag dat u aanbiedt.");
    if (d.bedrag > c.bedrag) return weiger("Het aanbod is hoger dan de gevraagde schade.");
    if (d.aansprakelijk && !c.bewijs.length) return weiger("Er is nog geen bewijs van de schade.");
    // Wist de gemeente ervan, dan hoort een afwijzing daarop in te gaan.
    if (!d.aansprakelijk && c.onderzoek.gebrek && (c.bekend || []).length && !/melding/i.test(d.motivering)) return weiger("Er waren al meldingen over deze plek. Leg in de motivering uit wat daarmee is gedaan.");
    return klaar([wijzig(id, { status: "voorstel", voorstel: { aansprakelijk: d.aansprakelijk, bedrag: d.aansprakelijk ? d.bedrag : 0, ...(d.eigenSchuld ? { eigenSchuld: d.eigenSchuld } : {}), motivering: d.motivering, op: nu } }), taak.klaar(id, "beoordelen", nu), wekkers.annuleer(id, "termijn"),
      taak.open(id, "reageren", { titel: d.aansprakelijk ? "Neemt u ons voorstel aan?" : "Reageer op ons standpunt", voor: c.inwoner, handeling: z("voorstel-beantwoord"), deadline: tijd.eindeDag(tijd.weken(nu, 4)) }, nu)]);
  }
  if (soort === "voorstel-beantwoord") {
    if (c.status !== "voorstel") return weiger("Er ligt geen voorstel.");
    if (d.akkoord) return klaar([taak.klaar(id, "reageren", nu), ...sluit(id, c.voorstel.aansprakelijk ? "uitbetaald" : "afgewezen", nu).filter((x) => x && !x.resourceId.endsWith("/reageren"))]);
    if (!d.toelichting) return weiger("Schrijf op waarom u het niet eens bent.");
    return klaar([wijzig(id, { status: "betwist", voorstel: { ...c.voorstel, reactie: d.toelichting } }), taak.klaar(id, "reageren", nu), beoordelen("voorstel-gedaan", "Inwoner is het niet eens: opnieuw bekijken")]);
  }
  if (soort === "afgesloten") return c.status === "betwist" ? klaar(sluit(id, "afgewezen", nu, { voorstel: { ...c.voorstel, slot: d.motivering } })) : weiger("Afsluiten kan alleen als de inwoner het niet eens is en u bij uw standpunt blijft.");
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const c = i.stand, nu = i.nu, id = i.event.subject, soort = soortVan(i.event.type, Z + ".");
  if (!c || !c.inwoner) return null;
  const naar = (k, o, t, x) => ({ handelingen: [verstuur(id, k, c.inwoner, o, t, nu), ...(x || [])] });
  if (soort === "ingediend") return c.status === "doorverwezen"
    ? naar("doorverwezen", "Vraag nadeelcompensatie aan", "U heeft minder omzet door werk aan de weg. Daarvoor is een andere regeling: nadeelcompensatie. U hoeft dan niet te bewijzen dat de gemeente een fout maakte.")
    : naar("ontvangen", "We hebben uw schademelding", `Uw nummer is ${c.nummer}. U hoort voor ${tijd.leesbaar(c.reactieVoor)} van ons. Bewaar kapotte spullen en rekeningen. Bent u verzekerd? Meld het ook bij uw eigen verzekeraar.`);
  if (soort === "gegevens-gevraagd") return naar("aanvullen", "Stuur bewijs van uw schade", c.gevraagd);
  if (soort === "voorstel-gedaan") return naar("voorstel-" + c.voorstel.op, c.voorstel.aansprakelijk ? "We willen uw schade vergoeden" : "We vergoeden uw schade niet", `${c.voorstel.motivering}${c.voorstel.aansprakelijk ? ` We bieden ${euro(c.voorstel.bedrag)}.` : ""} Niet eens? Laat het ons weten. U kunt ook naar de rechter; dit is geen besluit waartegen u bezwaar kunt maken.`);
  if (soort === "voorstel-beantwoord" && c.status === "uitbetaald") return { handelingen: [{ type: "nl.vng.uitbetalingen.uitbetaling.gevraagd", subject: `${id}/uitbetaling/1`, data: { zaak: id, aan: c.inwoner, bedrag: c.voorstel.bedrag, omschrijving: `schadevergoeding ${c.nummer}`, rekening: c.rekening } }] };
  return null;
}

function wekker(i) {
  const c = i.stand;
  if (!c || DICHT.includes(c.status)) return null;
  return { handelingen: [verstuur(i.wekker.zaak, "termijn", c.behandelaar || "team:" + TEAM, "Nog twee weken voor een schadeclaim", `${c.nummer}: stuur een standpunt, of bel de inwoner als het langer duurt.`, i.nu)] };
}

function mogelijk(i) {
  const c = i.stand;
  if (!c) return [z("ingediend")];
  if (!c.schadeOp || DICHT.includes(c.status)) return [];
  return ["ingetrokken", "aangevuld", "gegevens-gevraagd", ...({ ingediend: ["onderzoek-gevraagd"], onderzoek: c.onderzoek ? ["voorstel-gedaan", ...(c.verzekeraar ? ["verzekeraar-geantwoord"] : ["verzekeraar-gevraagd"])] : ["onderzocht"], voorstel: ["voorstel-beantwoord"], betwist: ["voorstel-gedaan", "afgesloten"] }[c.status] || [])].map(z);
}
