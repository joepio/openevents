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

const uitgebreid = (act) => act.includes("milieu") || act.includes("afwijken-omgevingsplan");
const legesVan = (bouwkosten) => Math.max(15000, Math.round((bouwkosten || 0) * 100 * 0.03));

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, a = i.stand, nu = i.nu, zaak = e.subject;
  const soort = soortVan(e.type, P);

  if (soort === "aanvraag.ingediend") {
    if (a) return weiger("Deze aanvraag bestaat al.");
    const rol = (i.actor.claims || {}).rol;
    const aanvrager = rol === "dso" ? d.namens : i.actor.id;
    if (!aanvrager) return weiger("Het Omgevingsloket geeft de aanvrager mee (namens).");
    const procedure = uitgebreid(d.activiteiten) ? "uitgebreid" : "regulier";
    const beslistermijn = tijd.eindeDag(procedure === "uitgebreid" ? tijd.maanden(nu, 6) : tijd.weken(nu, 8));
    return klaar([
      maak(zaak, A, {
        aanvrager, activiteiten: d.activiteiten, omschrijving: d.omschrijving, adres: d.adres,
        bouwkosten: d.bouwkosten || 0, procedure, status: "in-behandeling", ontvangen: nu,
        beslistermijn, verlengd: false, leges: legesVan(d.bouwkosten), team: "vergunningen", stukken: d.stukken || [],
      }),
      taak.open(zaak, "beoordelen", { titel: `Aanvraag beoordelen: ${d.omschrijving}`, team: "vergunningen", handeling: h("besloten"), deadline: beslistermijn }, nu),
      wekkers.zet(zaak, "beslistermijn-bijna", tijd.dagen(beslistermijn, -7)),
      wekkers.zet(zaak, "beslistermijn", beslistermijn),
    ]);
  }

  if (soort === "zienswijze.ingediend") {
    if (a) return weiger("Deze zienswijze bestaat al.");
    const z = stand(d.zaak);
    if (!z || z.status !== "ontwerp-ter-inzage") return weiger("Op deze aanvraag ligt geen ontwerpbesluit ter inzage.");
    if (nu > z.terInzageTot) return weiger("De termijn voor zienswijzen is voorbij.");
    return klaar([maak(zaak, P + "zienswijze", { zaak: d.zaak, indiener: i.actor.id, tekst: d.tekst, ingediend: nu })]);
  }

  if (soort === "advies.gegeven") {
    if (!a || a.status !== "gevraagd") return weiger("Er staat geen adviesvraag open.");
    return klaar([
      wijzig(zaak, { status: "gegeven", advies: d.advies, toelichting: d.toelichting || "" }),
      taak.klaar(a.zaak, "advies-" + a.adviseur, nu),
    ]);
  }

  if (!a) return weiger("Deze aanvraag bestaat niet.");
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
    return klaar([
      bestaat(id) ? wijzig(id, { status: "gevraagd", vraag: d.vraag, advies: null }) : maak(id, P + "advies", { zaak, adviseur: d.adviseur, vraag: d.vraag, status: "gevraagd" }),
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
  if (soort === "aanvraag.besloten") {
    if (a.status === "aanvulling-gevraagd") return weiger("Wacht op de aanvulling, of laat de aanvraag buiten behandeling.");
    if (a.procedure === "uitgebreid" && a.status !== "besluitvorming")
      return weiger("Bij de uitgebreide procedure eerst het ontwerpbesluit ter inzage, en de zienswijzetermijn afwachten.");
    const lopend = query(P + "advies", `zaak = '${zaak}' AND status = 'gevraagd'`);
    if (lopend.length) return weiger(`Er wacht nog advies van ${lopend.map((x) => x.adviseur).join(", ")}.`);
    if (d.uitkomst === "geweigerd" && query(P + "advies", `zaak = '${zaak}' AND advies = 'negatief'`).length === 0 && !d.motivering.trim())
      return weiger("Een weigering moet gemotiveerd zijn.");
    const bezwaar = a.procedure === "regulier";
    const besluit = {
      zaak, voor: a.aanvrager, uitkomst: d.uitkomst, datum: nu, motivering: d.motivering, voorschriften: d.voorschriften || [],
      rechtsmiddel: bezwaar ? "bezwaar" : "beroep", bezwaarTot: tijd.eindeDag(tijd.weken(nu, 6)),
    };
    return klaar([
      maak(`${zaak}/besluit`, P + "besluit", besluit),
      wijzig(zaak, { status: "besloten", besluit: `${zaak}/besluit`, uitkomst: d.uitkomst }),
      taak.klaar(zaak, "beoordelen", nu),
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
    // Wie een zienswijze gaf, hoort het besluit ook.
    for (const z of query(P + "zienswijze", `zaak = '${zaak}'`))
      uit.push(verstuur(z._meta.subject, "besluit", z.indiener, "Besluit op een aanvraag waarop u reageerde",
        `Op de aanvraag "${s.omschrijving}" is besloten: ${b.uitkomst}. ${rm}`, i.nu));
    return { handelingen: uit };
  }
  if (soort === "zienswijze.ingediend")
    return { handelingen: [verstuur(zaak, "ontvangen", s.indiener, "Uw zienswijze is ontvangen", "We betrekken uw zienswijze bij het besluit en laten u het besluit weten.", i.nu)] };
  return null;
}

function wekker(i) {
  const w = i.wekker, a = i.stand;
  if (!a) return null;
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
  if (a.adviseur) return a.status === "gevraagd" ? [P + "advies.gegeven"] : [];
  if (a.indiener) return [];
  const uit = [];
  if (a.status === "in-behandeling") {
    uit.push(h("aanvulling-gevraagd"), h("advies-gevraagd"));
    if (a.procedure === "regulier") { uit.push(h("besloten")); if (!a.verlengd) uit.push(h("verlengd")); }
    else uit.push(h("ontwerp-ter-inzage"));
  }
  if (a.status === "aanvulling-gevraagd") uit.push(h("aangevuld"));
  if (a.status === "besluitvorming") uit.push(h("besloten"), h("advies-gevraagd"));
  if (["in-behandeling", "aanvulling-gevraagd", "ontwerp-ter-inzage", "besluitvorming"].includes(a.status)) uit.push(h("ingetrokken"));
  return uit;
}
