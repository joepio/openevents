// Woo-verzoek (Wet open overheid, art. 4.1 tot 4.4, 5.1, 5.2).
//
// Beslissen binnen vier weken, eenmaal verdagen met twee (4.4 lid 1 en 2). Derden die
// bezwaar kunnen hebben, krijgen twee weken voor een zienswijze; zolang staat de
// termijn stil (4.4 lid 3 en 4, vereenvoudigd). Elk document krijgt een oordeel; niet
// (helemaal) openbaar alleen met een weigergrond. Het besluit maakt een publicatie die
// iedereen kan lezen.

const P = "nl.vng.woo.verzoek.";
const h = (s) => P + s;

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, v = i.stand, nu = i.nu, zaak = e.subject;
  const soort = soortVan(e.type, P);
  if (soort === "ingediend") {
    if (v) return weiger("Dit verzoek bestaat al.");
    const beslistermijn = tijd.eindeDag(tijd.weken(nu, 4));
    return klaar([
      maak(zaak, "nl.vng.woo.verzoek", { verzoeker: i.actor.id, onderwerp: d.onderwerp, status: "in-behandeling", ontvangen: nu, beslistermijn, verdaagd: false, derden: [], documenten: [] }),
      taak.open(zaak, "behandelen", { titel: `Woo: ${d.onderwerp}`, team: "woo", handeling: h("besloten"), deadline: beslistermijn }, nu),
      wekkers.zet(zaak, "beslistermijn", beslistermijn),
    ]);
  }
  if (!v) return weiger("Dit verzoek bestaat niet.");
  if (["besloten", "ingetrokken"].includes(v.status)) return weiger(`Het verzoek is ${v.status}.`);

  if (soort === "verdaagd") {
    if (v.verdaagd) return weiger("Al een keer verdaagd (Woo 4.4 lid 2).");
    const beslistermijn = tijd.eindeDag(tijd.weken(v.beslistermijn, 2));
    return klaar([wijzig(zaak, { verdaagd: true, beslistermijn, verdagingsreden: d.reden }), wekkers.verzet(zaak, "beslistermijn", beslistermijn), wijzig(taak.id(zaak, "behandelen"), { deadline: beslistermijn })]);
  }
  if (soort === "documenten-beoordeeld") {
    const zonderGrond = d.documenten.filter((x) => x.oordeel !== "openbaar" && !x.grond);
    if (zonderGrond.length) return weiger(`Geef een weigergrond (Woo 5.1 of 5.2) voor: ${zonderGrond.map((x) => x.titel).join(", ")}.`);
    const per = {};
    for (const x of v.documenten || []) per[x.id] = x;
    for (const x of d.documenten) per[x.id] = x;
    return klaar([wijzig(zaak, { documenten: Object.keys(per).sort().map((k) => per[k]) })]);
  }
  if (soort === "zienswijze-gevraagd") {
    if (v.status !== "in-behandeling") return weiger("Er loopt al een zienswijzeronde.");
    const tot = tijd.eindeDag(tijd.weken(nu, 2));
    return klaar([
      wijzig(zaak, { status: "zienswijze-derden", derden: d.derden, zienswijzeTot: tot, opgeschortSinds: nu, zienswijzen: {} }),
      ...d.derden.map((x, n) => taak.open(zaak, "zienswijze-" + n, { titel: `Geef uw zienswijze: openbaarmaking van "${v.onderwerp}"`, voor: x, handeling: h("zienswijze-gegeven"), deadline: tot }, nu)),
      wekkers.zet(zaak, "zienswijzen", tot),
    ]);
  }
  if (soort === "zienswijze-gegeven") {
    if (v.status !== "zienswijze-derden") return weiger("Er wordt geen zienswijze gevraagd.");
    const n = v.derden.indexOf(i.actor.id);
    const zienswijzen = { ...(v.zienswijzen || {}), [String(n)]: { door: i.actor.id, tekst: d.zienswijze, op: nu } };
    const alles = Object.keys(zienswijzen).length === v.derden.length;
    return klaar([
      wijzig(zaak, { zienswijzen: { [String(n)]: zienswijzen[String(n)] } }),
      taak.klaar(zaak, "zienswijze-" + n, nu),
      ...(alles ? hervat(v, zaak, nu) : []),
    ]);
  }
  if (soort === "zienswijzetermijn-voorbij") {
    if (v.status !== "zienswijze-derden") return weiger("Geen zienswijzeronde.");
    return klaar([...hervat(v, zaak, nu), ...v.derden.map((_, n) => taak.vervalt(zaak, "zienswijze-" + n))]);
  }
  if (soort === "besloten") {
    if (v.status !== "in-behandeling") return weiger("Eerst de zienswijzen afwachten.");
    if (!(v.documenten || []).length) return weiger("Beoordeel eerst de documenten.");
    const openbaar = v.documenten.filter((x) => x.oordeel !== "niet-openbaar");
    const commits = [
      wijzig(zaak, { status: "besloten", besloten: nu, motivering: d.motivering, besluit: `${zaak}/publicatie` }),
      taak.klaar(zaak, "behandelen", nu), wekkers.annuleer(zaak, "beslistermijn"),
    ];
    if (openbaar.length)
      commits.push(maak(`${zaak}/publicatie`, "nl.vng.woo.publicatie", { zaak, titel: `Woo-besluit: ${v.onderwerp}`, documenten: openbaar, gepubliceerd: nu }));
    return klaar(commits);
  }
  if (soort === "ingetrokken") return klaar([wijzig(zaak, { status: "ingetrokken" }), taak.vervalt(zaak, "behandelen"), wekkers.annuleer(zaak, "beslistermijn")]);
  return weiger(`Onbekende handeling ${e.type}.`);
}

// Na de zienswijzen loopt de termijn weer, verlengd met de dagen dat hij stilstond.
function hervat(v, zaak, nu) {
  const stil = Math.max(0, tijd.verschilDagen(v.opgeschortSinds, nu));
  const beslistermijn = tijd.eindeDag(tijd.dagen(v.beslistermijn, stil));
  return [
    wijzig(zaak, { status: "in-behandeling", beslistermijn, opgeschortSinds: null }),
    wekkers.annuleer(zaak, "zienswijzen"),
    wekkers.verzet(zaak, "beslistermijn", beslistermijn),
    wijzig(taak.id(zaak, "behandelen"), { deadline: beslistermijn }),
  ];
}

function reageer(i) {
  const e = i.event, v = i.stand, zaak = e.subject, soort = soortVan(e.type, P);
  if (!v) return null;
  if (soort === "ingediend")
    return { handelingen: [verstuur(zaak, "ontvangen", v.verzoeker, "Uw Woo-verzoek is ontvangen", `We beslissen uiterlijk ${tijd.leesbaar(v.beslistermijn)}.`, i.nu)] };
  // De taak noemt het onderwerp: dat gaat mee met een verbetering.
  if (soort === "gecorrigeerd") {
    const t = stand(taak.id(zaak, "behandelen"));
    return t && t.status === "open" ? { handelingen: [taak.handeling(wijzig(taak.id(zaak, "behandelen"), { titel: `Woo: ${v.onderwerp}` }))] } : null;
  }
  if (soort === "verdaagd")
    return { handelingen: [verstuur(zaak, "verdaagd", v.verzoeker, "We hebben meer tijd nodig", `We beslissen uiterlijk ${tijd.leesbaar(v.beslistermijn)}. ${v.verdagingsreden}`, i.nu)] };
  if (soort === "besloten") {
    const open = v.documenten.filter((x) => x.oordeel !== "niet-openbaar").length;
    return { handelingen: [verstuur(zaak, "besluit", v.verzoeker, "Besluit op uw Woo-verzoek",
      `${open} van de ${v.documenten.length} documenten worden (deels) openbaar. ${v.motivering}`, i.nu)] };
  }
  return null;
}

function wekker(i) {
  const w = i.wekker, v = i.stand;
  if (!v) return null;
  if (w.naam === "zienswijzen" && v.status === "zienswijze-derden") return { handelingen: [{ type: h("zienswijzetermijn-voorbij"), subject: w.zaak, data: {} }] };
  if (w.naam === "beslistermijn" && v.status === "in-behandeling")
    return { handelingen: [verstuur(w.zaak, "te-laat", v.verzoeker, "We zijn te laat", "U kunt ons in gebreke stellen; daarna geldt een dwangsom (Awb 4:17).", i.nu)] };
  return null;
}

function mogelijk(i) {
  const v = i.stand;
  if (!v) return [h("ingediend")];
  if (v.status === "in-behandeling") return [h("documenten-beoordeeld"), h("zienswijze-gevraagd"), h("besloten"), h("ingetrokken"), ...(v.verdaagd ? [] : [h("verdaagd")])];
  if (v.status === "zienswijze-derden") return [h("zienswijze-gegeven"), h("documenten-beoordeeld")];
  return [];
}
