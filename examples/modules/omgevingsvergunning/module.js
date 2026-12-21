// Omgevingsvergunning (Omgevingswet, Awb).
//
// Regulier (Ow 16.64): beslissen binnen acht weken, eenmaal verlengen met zes weken.
// Uitgebreid (afd. 3.4 Awb, Ow 16.65): ontwerpbesluit zes weken ter inzage, iedereen
// kan een zienswijze geven, beslissen binnen zes maanden. Hier: uitgebreid als er
// een milieuactiviteit of afwijking van het omgevingsplan bij zit (vereenvoudigd).
// Aanvullen (Awb 4:5, 4:15): de termijn staat stil tot de aanvulling er is; komt die
// niet, dan buiten behandeling. Adviezen zijn eigen resources met een taak voor de
// adviseur. Het besluit is een eigen resource; daartegen kan bezwaar (module bezwaar)
// of, na de uitgebreide procedure, beroep.

const P = "nl.vng.omgevingsvergunning.";
const A = P + "aanvraag";
const h = (s) => P + "aanvraag." + s;

const EXTERN = ["veiligheidsregio", "waterschap", "rce", "provincie"];
const uitgebreid = (act) => act.includes("milieu") || act.includes("afwijken-omgevingsplan");
const eq = (veld, waarde) => ({ op: "=", args: [{ property: veld }, waarde] });

// ---------- leges ----------
// De legesverordening is data: een functioneel beheerder stelt een versie vast met
// `legesverordening.vastgesteld` (tarieven per activiteit, ingangsdatum). Een aanvraag
// rekent met de versie die gold op de dag van ontvangst; staat er geen, dan met de
// standaard hieronder. Een tariefregel: vast bedrag, of percentage van de bouwkosten
// met een minimum en maximum (alles in eurocent). Elke activiteit in de aanvraag telt,
// ook twee van hetzelfde type (VRG19).
const STANDAARD = { id: "standaard", titel: "Standaardtarief (geen verordening vastgesteld)", geldigVanaf: "2000-01-01",
  minimum: 15000, regels: [{ activiteit: "bouwen", omschrijving: "Bouwactiviteit, 3% van de bouwkosten", percentage: 3 }] };

function verordeningOp(datum) {
  const r = query(P + "legesverordening", eq("status", "vastgesteld"))
    .filter((v) => v.geldigVanaf <= tijd.datum(datum)).sort((a, b) => (a.geldigVanaf < b.geldigVanaf ? 1 : -1));
  return r.length ? { ...r[0], id: r[0]._meta.subject } : STANDAARD;
}

function legesVoor(activiteiten, bouwkosten, datum) {
  const v = verordeningOp(datum);
  const regels = [];
  for (const act of activiteiten || []) {
    const t = v.regels.find((r) => r.activiteit === act);
    if (!t) continue;
    let bedrag = t.bedrag || 0;
    if (t.percentage) bedrag = Math.round((bouwkosten || 0) * 100 * t.percentage / 100);
    if (t.minimum) bedrag = Math.max(t.minimum, bedrag);
    if (t.maximum) bedrag = Math.min(t.maximum, bedrag);
    regels.push({ activiteit: act, omschrijving: t.omschrijving || act, bedrag });
  }
  const som = regels.reduce((x, r) => x + r.bedrag, 0);
  return { verordening: v.id, titel: v.titel, regels, totaal: Math.max(v.minimum || 0, som), ...(v.vierOgenVanaf != null ? { vierOgenVanaf: v.vierOgenVanaf } : {}) };
}

// Wat er bij een activiteit vanzelf gebeurt: een advies dat altijd nodig is.
const VASTE_ADVIEZEN = { rijksmonument: { adviseur: "erfgoed", vraag: "Advies van de commissie erfgoed over de wijziging van het rijksmonument." } };

// Vier ogen (VRG10): een besluit met een rijksmonument of hoge leges laat de behandelaar
// toetsen door een collega. Wie het concept ter toetsing gaf, besluit niet zelf.
// Vanaf welk legesbedrag dat geldt, staat in de verordening (`vierOgenVanaf`).
const vierOgen = (a) => (a.activiteiten || []).includes("rijksmonument") ||
  ((a.legesSpecificatie || {}).vierOgenVanaf != null && a.leges >= a.legesSpecificatie.vierOgenVanaf);

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, a = i.stand, nu = i.nu, zaak = e.subject;
  const soort = soortVan(e.type, P);

  if (soort === "aanvraag.ingediend") {
    if (a) return weiger("Deze aanvraag bestaat al.");
    const rol = (i.actor.claims || {}).rol;
    const aanvrager = rol === "dso" ? d.namens : i.actor.id;
    if (!aanvrager) return weiger("Het Omgevingsloket geeft de aanvrager mee (namens).");
    if (d.verzoeknummer && query(A, eq("verzoeknummer", d.verzoeknummer)).length)
      return weiger(`Verzoek ${d.verzoeknummer} is al ontvangen; een aanvulling gaat met dso-aangevuld.`);
    const procedure = uitgebreid(d.activiteiten) ? "uitgebreid" : "regulier";
    const beslistermijn = tijd.eindeDag(procedure === "uitgebreid" ? tijd.maanden(nu, 6) : tijd.weken(nu, 8));
    const leges = legesVoor(d.activiteiten, d.bouwkosten, nu);
    // Monumentenregister (RCE, hier de stand-in in de BAG): is het pand een rijksmonument
    // en zit die activiteit er niet in, dan signaleren (GVO16, WNS26).
    const object = d.nummeraanduiding ? stand(d.nummeraanduiding) : null;
    const signalen = [];
    if (object && object.monument === "rijksmonument" && !d.activiteiten.includes("rijksmonument"))
      signalen.push("Het pand is een rijksmonument (monumentenregister), maar de rijksmonumentenactiviteit ontbreekt in de aanvraag.");
    const adviezen = [...new Set(d.activiteiten)].filter((x) => VASTE_ADVIEZEN[x]).map((x) => VASTE_ADVIEZEN[x]);
    return klaar([
      maak(zaak, A, {
        aanvrager, activiteiten: d.activiteiten, omschrijving: d.omschrijving, adres: d.adres,
        bouwkosten: d.bouwkosten || 0, procedure, status: "in-behandeling", ontvangen: nu,
        beslistermijn, verlengd: false, leges: leges.totaal, legesSpecificatie: leges, team: "vergunningen", stukken: d.stukken || [],
        ...(d.verzoeknummer ? { verzoeknummer: d.verzoeknummer, kanaal: "omgevingsloket" } : { kanaal: rol === "dso" ? "omgevingsloket" : "zelf" }),
        ...(d.verzoektype ? { verzoektype: d.verzoektype } : {}), ...(d.nummeraanduiding ? { nummeraanduiding: d.nummeraanduiding } : {}),
        ...(d.vragenboom ? { vragenboom: d.vragenboom } : {}), bijlagen: d.bijlagen || [], aanvullingen: [], signalen,
        ...(object && object.monument ? { monument: object.monument } : {}),
      }),
      taak.open(zaak, "beoordelen", { titel: `Aanvraag beoordelen: ${d.omschrijving}`, team: "vergunningen", handeling: h("besloten"), deadline: beslistermijn }, nu),
      ...adviezen.flatMap((x) => [
        maak(`${zaak}/advies/${x.adviseur}`, P + "advies", { zaak, adviseur: x.adviseur, vraag: x.vraag, status: "gevraagd", gevraagd: nu, extern: false }),
        taak.open(zaak, "advies-" + x.adviseur, { titel: `Advies (${x.adviseur}): ${d.omschrijving}`, toelichting: x.vraag, team: x.adviseur, handeling: P + "advies.gegeven", onderwerp: `${zaak}/advies/${x.adviseur}`, deadline: tijd.dagen(beslistermijn, -14) }, nu),
      ]),
      maak(`${zaak}/publicatie/aanvraag`, P + "publicatie", { zaak, soort: "aanvraag", adres: d.adres, gepubliceerd: nu, status: "gepubliceerd",
        kanaal: "officielebekendmakingen.nl",
        titel: `Aanvraag omgevingsvergunning ${d.adres}`, tekst: `Ontvangen op ${tijd.leesbaar(nu)}: ${d.omschrijving} (${d.activiteiten.join(", ")}). Hiertegen kunt u nog geen bezwaar maken.` }),
      wekkers.zet(zaak, "beslistermijn-bijna", tijd.dagen(beslistermijn, -7)),
      wekkers.zet(zaak, "beslistermijn", beslistermijn),
    ]);
  }

  if (soort === "publicatie.inzage-beeindigd") {
    if (!a || a.status !== "gepubliceerd") return weiger("Deze publicatie ligt niet ter inzage.");
    return klaar([wijzig(zaak, { status: "inzage-beeindigd", inzageBeeindigd: nu, terInzage: [] })]);
  }
  if (soort === "zienswijze.ingediend") {
    if (a) return weiger("Deze zienswijze bestaat al.");
    const z = stand(d.zaak);
    if (!z || z.status !== "ontwerp-ter-inzage") return weiger("Op deze aanvraag ligt geen ontwerpbesluit ter inzage.");
    if (nu > z.terInzageTot) return weiger("De termijn voor zienswijzen is voorbij.");
    return klaar([maak(zaak, P + "zienswijze", { zaak: d.zaak, indiener: i.actor.id, tekst: d.tekst, ingediend: nu })]);
  }

  if (soort === "advies.actieverzoek-uitgezet") {
    if (!a || a.status !== "gevraagd" || !a.extern) return weiger("Er staat geen externe adviesvraag open.");
    return klaar([wijzig(zaak, { samenwerking: d.samenwerking, actieverzoek: d.actieverzoek, uitgezet: nu, ...(d.ontvanger ? { ontvanger: d.ontvanger } : {}) })]);
  }
  if (soort === "advies.extern-ontvangen") {
    if (!a || a.status !== "gevraagd" || !a.extern) return weiger("Er staat geen externe adviesvraag open.");
    // Een bericht in de samenwerkingsruimte heeft geen veld voor het oordeel. Noemt de
    // ketenpartner het niet duidelijk, dan leest de behandelaar het en legt het vast.
    const duiden = d.advies === "zie-toelichting";
    const z = stand(a.zaak) || {};
    return klaar([
      wijzig(zaak, { status: "gegeven", advies: d.advies, toelichting: d.toelichting || "", ontvangen: nu, ...(d.documenten ? { documenten: d.documenten } : {}) }),
      taak.klaar(a.zaak, "advies-" + a.adviseur, nu),
      ...(duiden ? [taak.open(a.zaak, "advies-duiden-" + a.adviseur, { titel: `Advies ${a.adviseur} lezen en duiden: ${z.omschrijving || ""}`, toelichting: d.toelichting || "",
        team: "vergunningen", handeling: P + "advies.geduid", onderwerp: zaak, deadline: z.beslistermijn ? tijd.dagen(z.beslistermijn, -7) : tijd.werkdagen(nu, 5) }, nu)] : []),
    ]);
  }
  if (soort === "advies.geduid") {
    if (!a || a.advies !== "zie-toelichting") return weiger("Dit advies is al geduid.");
    return klaar([
      wijzig(zaak, { advies: d.advies, ...(d.toelichting ? { duiding: d.toelichting } : {}), geduidDoor: i.actor.id }),
      taak.klaar(a.zaak, "advies-duiden-" + a.adviseur, nu),
    ]);
  }
  if (soort === "publicatie.aangeleverd") {
    if (!a) return weiger("Deze publicatie bestaat niet.");
    if (a.kennisgeving) return weiger(`Deze publicatie is al aangeleverd als ${a.kennisgeving}.`);
    return klaar([wijzig(zaak, { kennisgeving: d.kennisgeving, bekendmaking: d.bekendmaking, aangeleverd: nu })]);
  }
  if (soort === "aanvraag.doorgestuurd") {
    if (!a.verzoeknummer) return weiger("Alleen een verzoek uit het Omgevingsloket gaat via het DSO-LV door.");
    return klaar([
      wijzig(zaak, { status: "doorgestuurd", doorgestuurdNaar: { oin: d.oin, naam: d.naam }, doorgestuurdReden: d.reden }),
      taak.vervalt(zaak, "beoordelen"),
      wekkers.annuleer(zaak, "beslistermijn"), wekkers.annuleer(zaak, "beslistermijn-bijna"),
    ]);
  }
  if (soort === "aanvraag.doorsturen-bevestigd") {
    if (a.doorgestuurdOp) return weiger("Het doorsturen is al bevestigd.");
    return klaar([wijzig(zaak, { doorgestuurdOp: nu })]);
  }
  if (soort === "advies.gegeven") {
    if (!a || a.status !== "gevraagd") return weiger("Er staat geen adviesvraag open.");
    return klaar([
      wijzig(zaak, { status: "gegeven", advies: d.advies, toelichting: d.toelichting || "" }),
      taak.klaar(a.zaak, "advies-" + a.adviseur, nu),
    ]);
  }

  if (soort === "legesverordening.vastgesteld") {
    if (a) return weiger("Deze versie bestaat al; stel een nieuwe versie vast.");
    const vorige = verordeningOp(d.geldigVanaf);
    return klaar([maak(zaak, P + "legesverordening", { titel: d.titel, geldigVanaf: d.geldigVanaf, minimum: d.minimum || 0, regels: d.regels,
      ...(d.vierOgenVanaf != null ? { vierOgenVanaf: d.vierOgenVanaf } : {}),
      status: "vastgesteld", vastgesteldDoor: i.actor.id, vastgesteld: nu, ...(vorige.id !== "standaard" ? { vorige: vorige.id } : {}) })]);
  }
  if (soort === "legesverordening.ingetrokken") {
    if (!a || a.status !== "vastgesteld") return weiger("Deze versie is niet vastgesteld.");
    return klaar([wijzig(zaak, { status: "ingetrokken", ingetrokkenDoor: i.actor.id })]);
  }

  if (!a) return weiger("Deze aanvraag bestaat niet.");

  // Een aanvullend verzoek uit het Omgevingsloket (STAM): dezelfde verzoeknummer, met
  // verwijzingen naar alle bijlagen. Alleen nieuwe of gewijzigde bijlagen worden
  // opgehaald (VRG27); wat er anders is dan eerder staat in de aanvulling (VRG26).
  // Komt het binnen na het afsluiten, dan blijft de zaak dicht maar krijgt het team een
  // signaal (VRG2).
  if (soort === "aanvraag.dso-aangevuld") {
    if (d.verzoeknummer !== a.verzoeknummer) return weiger("Dit verzoeknummer hoort niet bij deze zaak.");
    const oud = new Map((a.bijlagen || []).map((b) => [b.id, b]));
    const nieuw = d.bijlagen.filter((b) => !oud.has(b.id));
    const gewijzigd = d.bijlagen.filter((b) => oud.has(b.id) && oud.get(b.id).hash !== b.hash);
    const verwijderd = (a.bijlagen || []).filter((b) => !d.bijlagen.some((x) => x.id === b.id)).map((b) => b.id);
    const gegevens = {};
    for (const k of ["omschrijving", "bouwkosten", "activiteiten"]) if (d[k] !== undefined && JSON.stringify(d[k]) !== JSON.stringify(a[k])) gegevens[k] = { was: a[k], wordt: d[k] };
    const aanvulling = { ontvangen: nu, nieuw: nieuw.map((b) => b.id), gewijzigd: gewijzigd.map((b) => b.id), verwijderd, gegevens, ...(d.toelichting ? { toelichting: d.toelichting } : {}) };
    const bijlagen = [...(a.bijlagen || []).filter((b) => !verwijderd.includes(b.id) && !gewijzigd.some((x) => x.id === b.id)), ...gewijzigd, ...nieuw];
    const patch = { aanvullingen: [...(a.aanvullingen || []), aanvulling], bijlagen };
    for (const k of Object.keys(gegevens)) patch[k] = d[k];
    const dicht = !["in-behandeling", "aanvulling-gevraagd", "ontwerp-ter-inzage", "besluitvorming"].includes(a.status);
    if (dicht) return klaar([wijzig(zaak, { ...patch, signalen: [...(a.signalen || []), `Aanvulling ontvangen op ${tijd.leesbaar(nu)} terwijl de zaak ${a.status} is.`] }),
      taak.open(zaak, "mutatie-na-afsluiten", { titel: `Aanvulling na afsluiten: ${a.omschrijving}`, toelichting: "Bekijk of de zaak heropend moet worden of een nieuwe zaak nodig is.", team: "vergunningen" }, nu)]);
    if (a.status !== "aanvulling-gevraagd") return klaar([wijzig(zaak, patch)]);
    const stil = Math.max(0, tijd.verschilDagen(a.opgeschortSinds, nu));
    const beslistermijn = tijd.eindeDag(tijd.dagen(a.beslistermijn, stil));
    return klaar([
      wijzig(zaak, { ...patch, status: "in-behandeling", beslistermijn, opgeschortSinds: null, aanvullenVoor: null }),
      taak.klaar(zaak, "aanvullen", nu), wekkers.annuleer(zaak, "aanvullen"),
      wekkers.verzet(zaak, "beslistermijn-bijna", tijd.dagen(beslistermijn, -7)), wekkers.verzet(zaak, "beslistermijn", beslistermijn),
      wijzig(taak.id(zaak, "beoordelen"), { deadline: beslistermijn }),
    ]);
  }
  if (soort === "aanvraag.gerelateerd") {
    const ander = stand(d.zaak);
    if (!ander) return weiger("Die zaak kennen we niet.");
    if ((a.gerelateerd || []).some((r) => r.zaak === d.zaak)) return weiger("Die relatie bestaat al.");
    return klaar([wijzig(zaak, { gerelateerd: [...(a.gerelateerd || []), { zaak: d.zaak, type: ander._meta.type, relatie: d.relatie, door: i.actor.id, op: nu }] })]);
  }
  const open = ["in-behandeling", "aanvulling-gevraagd", "ontwerp-ter-inzage", "besluitvorming"].includes(a.status);
  if (!open) return weiger(`De aanvraag is ${a.status}.`);

  if (soort === "aanvraag.aanvulling-gevraagd") {
    if (a.status !== "in-behandeling") return weiger("Om aanvulling vragen kan tijdens de beoordeling.");
    const voor = tijd.eindeDag(tijd.dagen(nu, d.dagen || 28));
    return klaar([
      wijzig(zaak, { status: "aanvulling-gevraagd", aanvullenVoor: voor, opgeschortSinds: nu, gevraagd: d.wat }),
      taak.open(zaak, "aanvullen", { titel: "Vul uw aanvraag aan", toelichting: d.wat, voor: a.aanvrager, handeling: h("aangevuld"), deadline: voor }, nu),
      wekkers.zet(zaak, "aanvullen", voor),
    ]);
  }
  if (soort === "aanvraag.aangevuld") {
    if (a.status !== "aanvulling-gevraagd") return weiger("Er is niet om aanvulling gevraagd.");
    // De termijn stond stil: schuif hem op met de dagen dat er gewacht werd.
    const stil = Math.max(0, tijd.verschilDagen(a.opgeschortSinds, nu));
    const beslistermijn = tijd.eindeDag(tijd.dagen(a.beslistermijn, stil));
    return klaar([
      wijzig(zaak, { status: "in-behandeling", beslistermijn, opgeschortSinds: null, aanvullenVoor: null, stukken: [...(a.stukken || []), ...d.stukken] }),
      taak.klaar(zaak, "aanvullen", nu), wekkers.annuleer(zaak, "aanvullen"),
      wekkers.verzet(zaak, "beslistermijn-bijna", tijd.dagen(beslistermijn, -7)),
      wekkers.verzet(zaak, "beslistermijn", beslistermijn),
      wijzig(taak.id(zaak, "beoordelen"), { deadline: beslistermijn }),
    ]);
  }
  if (soort === "aanvraag.advies-gevraagd") {
    const id = `${zaak}/advies/${d.adviseur}`;
    if (bestaat(id) && stand(id).status === "gevraagd") return weiger(`Er loopt al een adviesvraag bij ${d.adviseur}.`);
    // Een ketenpartner (veiligheidsregio, waterschap, RCE) krijgt een actieverzoek in de
    // samenwerkingsruimte van het DSO; het antwoord komt terug als advies.extern-ontvangen.
    const extern = EXTERN.includes(d.adviseur);
    const velden = { status: "gevraagd", vraag: d.vraag, gevraagd: nu, extern,
      ...(extern ? { kanaal: "dso-samenwerken", samenwerking: a.verzoeknummer ? `${a.verzoeknummer}/samenwerking` : `${zaak}/samenwerking`, actieverzoek: `${zaak}/actieverzoek/${d.adviseur}` } : {}) };
    if (extern) return klaar([
      bestaat(id) ? wijzig(id, { ...velden, advies: null }) : maak(id, P + "advies", { zaak, adviseur: d.adviseur, ...velden }),
      wekkers.zet(id, "advies", tijd.dagen(a.beslistermijn, -14)),
    ]);
    return klaar([
      bestaat(id) ? wijzig(id, { ...velden, advies: null }) : maak(id, P + "advies", { zaak, adviseur: d.adviseur, ...velden }),
      taak.open(zaak, "advies-" + d.adviseur, { titel: `Advies (${d.adviseur}): ${a.omschrijving}`, toelichting: d.vraag, team: d.adviseur, handeling: P + "advies.gegeven", onderwerp: id, deadline: tijd.dagen(a.beslistermijn, -14) }, nu),
    ]);
  }
  if (soort === "aanvraag.verlengd") {
    if (a.procedure !== "regulier") return weiger("Verlengen hoort bij de reguliere procedure.");
    if (a.verlengd) return weiger("De termijn is al een keer verlengd (Ow 16.64 lid 2).");
    if (nu > a.beslistermijn) return weiger("Verlengen moet binnen de beslistermijn.");
    const beslistermijn = tijd.eindeDag(tijd.weken(a.beslistermijn, 6));
    return klaar([
      wijzig(zaak, { verlengd: true, beslistermijn, verlengingsreden: d.reden }),
      wekkers.verzet(zaak, "beslistermijn-bijna", tijd.dagen(beslistermijn, -7)),
      wekkers.verzet(zaak, "beslistermijn", beslistermijn),
      wijzig(taak.id(zaak, "beoordelen"), { deadline: beslistermijn }),
    ]);
  }
  if (soort === "aanvraag.ontwerp-ter-inzage") {
    if (a.procedure !== "uitgebreid") return weiger("Een ontwerpbesluit hoort bij de uitgebreide procedure.");
    if (a.status !== "in-behandeling") return weiger("Het ontwerp kan ter inzage als de aanvraag compleet is.");
    const tot = tijd.eindeDag(tijd.weken(nu, 6));
    return klaar([
      wijzig(zaak, { status: "ontwerp-ter-inzage", ontwerp: d.ontwerp, terInzageTot: tot }),
      wekkers.zet(zaak, "zienswijzen", tot),
    ]);
  }
  if (soort === "aanvraag.zienswijzetermijn-voorbij") {
    if (a.status !== "ontwerp-ter-inzage") return weiger("Er ligt niets ter inzage.");
    return klaar([wijzig(zaak, { status: "besluitvorming" })]);
  }
  if (soort === "aanvraag.ter-toetsing") {
    if (a.status === "aanvulling-gevraagd") return weiger("Wacht op de aanvulling.");
    return klaar([wijzig(zaak, { concept: { uitkomst: d.uitkomst, motivering: d.motivering, voorschriften: d.voorschriften || [] }, voorgesteldDoor: i.actor.id, terToetsingSinds: nu }),
      taak.open(zaak, "toetsen", { titel: `Concept besluit toetsen (vier ogen): ${a.omschrijving}`, toelichting: `Leges ${euro(a.leges)}; voorgesteld: ${d.uitkomst}.`, team: "vergunningen", handeling: h("besloten") }, nu)]);
  }
  if (soort === "aanvraag.besloten") {
    if (a.status === "aanvulling-gevraagd") return weiger("Wacht op de aanvulling, of laat de aanvraag buiten behandeling.");
    if (a.procedure === "uitgebreid" && a.status !== "besluitvorming")
      return weiger("Bij de uitgebreide procedure eerst het ontwerpbesluit ter inzage, en de zienswijzetermijn afwachten.");
    const lopend = query(P + "advies", `zaak = '${zaak}' AND status = 'gevraagd'`);
    if (lopend.length) return weiger(`Er wacht nog advies van ${lopend.map((x) => x.adviseur).join(", ")}.`);
    if (vierOgen(a) && !a.concept) return weiger("Dit besluit gaat eerst ter toetsing naar een collega (vier ogen).");
    if (a.concept && a.voorgesteldDoor === i.actor.id) return weiger("Vier ogen: wie het concept voorstelde, neemt het besluit niet zelf.");
    if (d.uitkomst === "geweigerd" && query(P + "advies", `zaak = '${zaak}' AND advies = 'negatief'`).length === 0 && !d.motivering.trim())
      return weiger("Een weigering moet gemotiveerd zijn.");
    const bezwaar = a.procedure === "regulier";
    const besluit = {
      zaak, voor: a.aanvrager, uitkomst: d.uitkomst, datum: nu, motivering: d.motivering, voorschriften: d.voorschriften || [],
      rechtsmiddel: bezwaar ? "bezwaar" : "beroep", bezwaarTot: tijd.eindeDag(tijd.weken(nu, 6)),
    };
    if (a.concept) { besluit.voorgesteldDoor = a.voorgesteldDoor; besluit.getoetstDoor = i.actor.id; }
    besluit.leges = a.leges; besluit.legesSpecificatie = a.legesSpecificatie || null;
    // Publicatie van het besluit (Ow 16.1, Bekendmakingswet) met de stukken ter inzage tot
    // het einde van de bezwaartermijn; daarna gaat de inzage vanzelf dicht (DI4, DI5).
    const pub = `${zaak}/publicatie/besluit`;
    return klaar([
      maak(`${zaak}/besluit`, P + "besluit", besluit),
      wijzig(zaak, { status: "besloten", besluit: `${zaak}/besluit`, uitkomst: d.uitkomst }),
      maak(pub, P + "publicatie", { zaak, soort: "besluit", adres: a.adres, gepubliceerd: nu, status: "gepubliceerd", kanaal: "officielebekendmakingen.nl",
        titel: `Omgevingsvergunning ${d.uitkomst}: ${a.adres}`, tekst: `${a.omschrijving} (${a.activiteiten.join(", ")}). Besluit van ${tijd.leesbaar(nu)}. ${besluit.rechtsmiddel === "bezwaar" ? "Bezwaar" : "Beroep"} kan tot ${tijd.leesbaar(besluit.bezwaarTot)}.`,
        terInzage: [`${zaak}/besluit`, ...(a.bijlagen || []).filter((b) => b.openbaar).map((b) => b.id)], terInzageTot: besluit.bezwaarTot,
        url: `/publicaties/${encodeURIComponent(pub)}` }),
      wekkers.zet(pub, "einde-inzage", besluit.bezwaarTot),
      taak.klaar(zaak, "beoordelen", nu), taak.klaar(zaak, "toetsen", nu),
      wekkers.annuleer(zaak, "beslistermijn"), wekkers.annuleer(zaak, "beslistermijn-bijna"),
    ]);
  }
  if (soort === "aanvraag.buiten-behandeling") {
    if (a.status !== "aanvulling-gevraagd") return weiger("Alleen na een onbeantwoorde vraag om aanvulling.");
    return klaar([
      maak(`${zaak}/besluit`, P + "besluit", { zaak, voor: a.aanvrager, uitkomst: "buiten-behandeling", datum: nu, rechtsmiddel: "bezwaar", bezwaarTot: tijd.eindeDag(tijd.weken(nu, 6)),
        motivering: `Gevraagd was: ${a.gevraagd}. Dat hebben we niet voor ${tijd.leesbaar(a.aanvullenVoor)} ontvangen (Awb 4:5).` }),
      wijzig(zaak, { status: "buiten-behandeling", besluit: `${zaak}/besluit` }),
      taak.vervalt(zaak, "aanvullen"), taak.vervalt(zaak, "beoordelen"),
      wekkers.annuleer(zaak, "beslistermijn"), wekkers.annuleer(zaak, "beslistermijn-bijna"),
    ]);
  }
  if (soort === "aanvraag.ingetrokken") {
    return klaar([
      wijzig(zaak, { status: "ingetrokken" }), taak.vervalt(zaak, "beoordelen"),
      wekkers.annuleer(zaak, "beslistermijn"), wekkers.annuleer(zaak, "beslistermijn-bijna"),
    ]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const e = i.event, s = i.stand;
  if (!s) return null;
  if (e.type === "nl.vng.betalingen.betaling.voldaan") return null; // leges: vastgelegd bij de betaling zelf
  const zaak = e.subject, soort = soortVan(e.type, P);
  // De open taken noemen de omschrijving: die gaat mee met een verbetering.
  if (soort === "aanvraag.gecorrigeerd")
    return { handelingen: query("openevents.taak", `zaak = '${zaak}' AND status = 'open'`)
      .map((t) => [t, t.naam === "beoordelen" ? "Aanvraag beoordelen" : t.naam.startsWith("advies-") ? `Advies (${t.naam.slice(7)})` : null])
      .filter(([t, begin]) => begin && t.titel !== `${begin}: ${s.omschrijving}`)
      .map(([t, begin]) => taak.handeling(wijzig(t._meta.subject, { titel: `${begin}: ${s.omschrijving}` }))) };
  if (soort === "aanvraag.ingediend")
    return { handelingen: [
      verstuur(zaak, "ontvangen", s.aanvrager, "Uw aanvraag omgevingsvergunning is ontvangen",
        `We beslissen uiterlijk ${tijd.leesbaar(s.beslistermijn)} (${s.procedure === "uitgebreid" ? "uitgebreide procedure: eerst een ontwerpbesluit waarop iedereen kan reageren" : "reguliere procedure, eenmaal te verlengen met zes weken"}).`, i.nu),
      { type: "nl.vng.betalingen.betaling.gevraagd", subject: `${zaak}/betaling/leges`,
        data: { zaak, voor: s.aanvrager, bedrag: s.leges, omschrijving: `leges omgevingsvergunning (${s.omschrijving})`, termijnDagen: 30 } },
    ] };
  if (soort === "aanvraag.aanvulling-gevraagd")
    return { handelingen: [verstuur(zaak, "aanvulling-" + tijd.datum(i.nu), s.aanvrager, "We hebben meer informatie nodig",
      `${s.gevraagd}\n\nStuur dit voor ${tijd.leesbaar(s.aanvullenVoor)}. Tot dan staat de beslistermijn stil. Ontvangen we het niet, dan kunnen we uw aanvraag niet behandelen.`, i.nu)] };
  if (soort === "aanvraag.verlengd")
    return { handelingen: [verstuur(zaak, "verlengd", s.aanvrager, "We hebben meer tijd nodig",
      `We beslissen nu uiterlijk ${tijd.leesbaar(s.beslistermijn)}. Reden: ${s.verlengingsreden}.`, i.nu)] };
  if (soort === "aanvraag.ontwerp-ter-inzage")
    return { handelingen: [verstuur(zaak, "ter-inzage", s.aanvrager, "Ontwerpbesluit ter inzage",
      `Het ontwerpbesluit ligt tot ${tijd.leesbaar(s.terInzageTot)} ter inzage. Iedereen kan in die tijd een zienswijze geven.`, i.nu)] };
  if (soort === "aanvraag.besloten" || soort === "aanvraag.buiten-behandeling") {
    const b = stand(s.besluit);
    const rm = b.rechtsmiddel === "bezwaar"
      ? `Bent u het er niet mee eens, dan kunt u tot ${tijd.leesbaar(b.bezwaarTot)} bezwaar maken (besluit ${s.besluit}).`
      : `Bent u het er niet mee eens, dan kunt u tot ${tijd.leesbaar(b.bezwaarTot)} in beroep bij de rechtbank.`;
    const uit = [verstuur(zaak, "besluit", s.aanvrager, `Besluit: vergunning ${b.uitkomst}`, `${b.motivering}\n\n${rm}`, i.nu)];
    // Na een verleende vergunning met bouwen plant toezicht een controle bij de vergunning
    // (casus 1 eindigt bij "toezicht inplannen"), met de voorschriften als checklist.
    if (b.uitkomst === "verleend" && (s.activiteiten || []).some((x) => ["bouwen", "rijksmonument", "splitsen"].includes(x)))
      uit.push({ type: "nl.vng.toezicht.controle.gepland", subject: `${zaak}/toezicht`,
        data: { adres: s.adres, ...(s.nummeraanduiding ? { nummeraanduiding: s.nummeraanduiding } : {}), aanleiding: "vergunning", vergunning: zaak,
          omschrijving: `Controle bouw: ${s.omschrijving}`, gepland: tijd.datum(tijd.weken(i.nu, 8)), themas: s.activiteiten } });
    // Wie een zienswijze gaf, hoort het besluit ook.
    for (const z of query(P + "zienswijze", `zaak = '${zaak}'`))
      uit.push(verstuur(z._meta.subject, "besluit", z.indiener, "Besluit op een aanvraag waarop u reageerde",
        `Op de aanvraag "${s.omschrijving}" is besloten: ${b.uitkomst}. ${rm}`, i.nu));
    return { handelingen: uit };
  }
  if (soort === "advies.gegeven" || soort === "advies.extern-ontvangen") {
    const z = stand(s.zaak);
    if (!z) return null;
    const aan = (stand(taak.id(s.zaak, "beoordelen")) || {}).behandelaar || "team:vergunningen";
    return { handelingen: [verstuur(zaak, "ontvangen", aan, `Advies ontvangen van ${s.adviseur}: ${s.advies}`,
      `${z.omschrijving} (${z.adres}).\n${s.toelichting || ""}\n\nZaak: ${s.zaak}\nAdvies: ${zaak}`, i.nu)] };
  }
  if (soort === "zienswijze.ingediend")
    return { handelingen: [verstuur(zaak, "ontvangen", s.indiener, "Uw zienswijze is ontvangen", "We betrekken uw zienswijze bij het besluit en laten u het besluit weten.", i.nu)] };
  return null;
}

function wekker(i) {
  const w = i.wekker, a = i.stand;
  if (!a) return null;
  if (w.naam === "einde-inzage" && a.status === "gepubliceerd") return { handelingen: [{ type: P + "publicatie.inzage-beeindigd", subject: w.zaak, data: {} }] };
  if (w.naam === "advies" && a.status === "gevraagd")
    return { handelingen: [verstuur(w.zaak, "te-laat", "team:vergunningen", `Advies ${a.adviseur} is er nog niet`, `Het actieverzoek ${a.actieverzoek || ""} is nog niet beantwoord. Rappelleer via de samenwerkingsruimte.`, i.nu)] };
  if (w.naam === "aanvullen" && a.status === "aanvulling-gevraagd") return { handelingen: [{ type: h("buiten-behandeling"), subject: w.zaak, data: {} }] };
  if (w.naam === "zienswijzen" && a.status === "ontwerp-ter-inzage") return { handelingen: [{ type: h("zienswijzetermijn-voorbij"), subject: w.zaak, data: {} }] };
  const open = ["in-behandeling", "besluitvorming"].includes(a.status);
  if (w.naam === "beslistermijn-bijna" && open)
    return { handelingen: [verstuur(w.zaak, "termijn-bijna", "team:vergunningen", "Beslistermijn over een week", `${a.omschrijving}: beslissen voor ${tijd.leesbaar(a.beslistermijn)}.${!a.verlengd && a.procedure === "regulier" ? " Verlengen kan nog." : ""}`, i.nu)] };
  if (w.naam === "beslistermijn" && open)
    return { handelingen: [verstuur(w.zaak, "te-laat", a.aanvrager, "We zijn te laat met beslissen",
      "Onder de Omgevingswet krijgt u de vergunning niet vanzelf. U kunt ons in gebreke stellen; beslissen we daarna niet binnen twee weken, dan krijgt u een dwangsom (Awb 4:17).", i.nu)] };
  return null;
}

function mogelijk(i) {
  const a = i.stand;
  if (!a) return [h("ingediend"), P + "zienswijze.ingediend"];
  if (a.adviseur) {
    if (a.status === "gegeven") return a.advies === "zie-toelichting" ? [P + "advies.geduid"] : [];
    if (a.status !== "gevraagd") return [];
    return a.extern ? [P + "advies.extern-ontvangen", ...(a.uitgezet ? [] : [P + "advies.actieverzoek-uitgezet"])] : [P + "advies.gegeven"];
  }
  if (a.soort && a.gepubliceerd) return a.kennisgeving ? [] : [P + "publicatie.aangeleverd"];
  if (a.regels) return [P + "legesverordening.ingetrokken"];
  if (a.indiener) return [];
  const uit = [];
  if (a.status === "in-behandeling") {
    uit.push(h("aanvulling-gevraagd"), h("advies-gevraagd"));
    if (a.procedure === "regulier") { uit.push(h("besloten"), h("ter-toetsing")); if (!a.verlengd) uit.push(h("verlengd")); }
    else uit.push(h("ontwerp-ter-inzage"));
  }
  if (a.status === "in-behandeling" && a.verzoeknummer) uit.push(h("doorgestuurd"));
  if (a.status === "doorgestuurd" && !a.doorgestuurdOp) uit.push(h("doorsturen-bevestigd"));
  if (a.status === "aanvulling-gevraagd") uit.push(h("aangevuld"));
  if (a.status === "besluitvorming") uit.push(h("besloten"), h("advies-gevraagd"));
  if (["in-behandeling", "aanvulling-gevraagd", "ontwerp-ter-inzage", "besluitvorming"].includes(a.status)) uit.push(h("ingetrokken"));
  if (a.verzoeknummer) uit.push(h("dso-aangevuld"));
  uit.push(h("gerelateerd"));
  return uit;
}

// Leges vooraf berekenen, met dezelfde code als bij de aanvraag: voor het Omgevingsloket,
// het KCC of een functioneel beheerder die een nieuwe verordening wil narekenen.
function vraag(i) {
  if (i.vraag !== "leges") return { fout: "Onbekende vraag." };
  const d = i.data || {};
  if (!Array.isArray(d.activiteiten) || !d.activiteiten.length) return { fout: "Geef de activiteiten." };
  return legesVoor(d.activiteiten, d.bouwkosten || 0, d.datum || i.nu);
}
