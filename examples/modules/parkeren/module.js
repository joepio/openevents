// Bewonersparkeervergunning.
//
// - Aanvragen: je woont in een vergunningsgebied en het kenteken staat op jouw naam
//   (houder of berijder, RDW). Per adres een maximum, per gebied een plafond; vol
//   betekent wachtlijst, op volgorde van aanvragen.
// - Betalen naar rato: de rest van het kalenderjaar, per begonnen maand.
// - Opzeggen: teruggave per hele resterende maand; de eerste op de wachtlijst krijgt
//   de plek aangeboden.
// - Verhuizen (de module verhuizing verwerkt een adres): buiten het gebied vervalt de
//   vergunning, met teruggave.

const P = "nl.vng.parkeren.vergunning.";
const T = "nl.vng.parkeren.vergunning";
const h = (s) => P + s;
const ACTIEF = ["actief", "wacht-op-betaling"];

const persoonVan = brp.persoon;
// AB123C, ab-123-c en AB-123-C zijn hetzelfde kenteken.
const kaal = (k) => String(k || "").replace(/-/g, "").toUpperCase();
const eq = (veld, waarde) => ({ op: "=", args: [{ property: veld }, waarde] });
const en = (...args) => ({ op: "and", args });
const inLijst = (veld, lijst) => ({ op: "in", args: [{ property: veld }, lijst] });

// Maanden van `nu` tot het einde van het jaar, de lopende maand meegeteld.
const restMaanden = (nu) => 12 - new Date(nu).getUTCMonth();
const naarRato = (jaartarief, nu) => Math.round((jaartarief * restMaanden(nu)) / 12);
const eindeJaar = (nu) => `${new Date(nu).getUTCFullYear()}-12-31T23:59:59.000Z`;

// Het voertuig bij een kenteken zoals het is ingetypt, of null.
function voertuig(kenteken) {
  const precies = query("nl.vng.basisregistraties.voertuig", eq("kenteken", kenteken));
  if (precies.length) return precies[0];
  const r = query("nl.vng.basisregistraties.voertuig", null).filter((v) => kaal(v.kenteken) === kaal(kenteken));
  return r.length ? r[0] : null;
}
function voertuigOk(kenteken, actor) {
  const v = voertuig(kenteken);
  return v && (v.houder === actor || v.berijder === actor);
}

function verwerk(i) {
  const e = i.handeling, v = i.stand, nu = i.nu, zaak = e.subject;
  let d = e.data || {};
  // Het kenteken zoals de RDW het schrijft, ook als het anders is ingetypt.
  if (d.kenteken) d = { ...d, kenteken: (voertuig(d.kenteken) || {}).kenteken || kaal(d.kenteken) };
  const soort = soortVan(e.type, P);

  if (soort === "aangevraagd") {
    if (v) return weiger("Deze aanvraag bestaat al.");
    const p = persoonVan(i.actor.id);
    if (!p || !p.adres) return weiger("U staat niet ingeschreven in deze gemeente.");
    const adres = stand(p.adres);
    if (!adres.parkeergebied) return weiger("Uw adres ligt niet in een vergunningsgebied; u heeft geen vergunning nodig.");
    const gebied = stand(adres.parkeergebied);
    if (!voertuigOk(d.kenteken, i.actor.id)) return weiger(`Kenteken ${d.kenteken} staat niet op uw naam (houder of berijder).`);
    if (query(T, en(eq("kenteken", d.kenteken), inLijst("status", [...ACTIEF, "wachtlijst"]))).length)
      return weiger(`Voor ${d.kenteken} is er al een vergunning of aanvraag.`);
    const opAdres = query(T, en(eq("adres", p.adres), inLijst("status", ACTIEF)));
    if (opAdres.length >= gebied.perAdres)
      return weiger(`Op uw adres zijn al ${opAdres.length} vergunningen; het maximum in ${gebied.naam} is ${gebied.perAdres}.`);
    const basis = { houder: i.actor.id, persoon: p._meta.subject, adres: p.adres, gebied: adres.parkeergebied, kenteken: d.kenteken, aangevraagd: nu };
    const inGebied = query(T, en(eq("gebied", adres.parkeergebied), inLijst("status", ACTIEF)));
    if (inGebied.length >= gebied.plafond)
      return klaar([maak(zaak, T, { ...basis, status: "wachtlijst" })]);
    return klaar([maak(zaak, T, { ...basis, status: "wacht-op-betaling", bedrag: naarRato(gebied.jaartarief, nu), geldigTot: eindeJaar(nu) })]);
  }
  if (!v) return weiger("Deze vergunning bestaat niet.");

  if (soort === "aangeboden") {
    if (v.status !== "wachtlijst") return weiger("Niet op de wachtlijst.");
    const gebied = stand(v.gebied);
    return klaar([wijzig(zaak, { status: "wacht-op-betaling", bedrag: naarRato(gebied.jaartarief, nu), geldigTot: eindeJaar(nu) })]);
  }
  if (soort === "betaald") {
    if (v.status !== "wacht-op-betaling") return weiger("Er wacht geen betaling.");
    return klaar([
      wijzig(zaak, { status: "actief", geldigVan: v.geldigVan || nu }),
      wekkers.zet(zaak, "verlengen", tijd.weken(v.geldigTot, -4)),
      wekkers.zet(zaak, "einde", v.geldigTot),
    ]);
  }
  if (soort === "kenteken-gewijzigd") {
    if (!["actief", "wachtlijst", "wacht-op-betaling"].includes(v.status)) return weiger(`De vergunning is ${v.status}.`);
    if (!voertuigOk(d.kenteken, i.actor.id)) return weiger(`Kenteken ${d.kenteken} staat niet op uw naam.`);
    if (query(T, en(eq("kenteken", d.kenteken), inLijst("status", [...ACTIEF, "wachtlijst"]))).length)
      return weiger(`Voor ${d.kenteken} is er al een vergunning.`);
    return klaar([wijzig(zaak, { kenteken: d.kenteken })]);
  }
  if (soort === "verlengd") {
    if (v.status !== "actief") return weiger("Alleen een actieve vergunning kun je verlengen.");
    if (nu < tijd.weken(v.geldigTot, -4)) return weiger(`Verlengen kan vanaf ${tijd.leesbaar(tijd.weken(v.geldigTot, -4))}.`);
    const gebied = stand(v.gebied);
    const jaar = new Date(v.geldigTot).getUTCFullYear() + 1;
    return klaar([
      wijzig(zaak, { status: "wacht-op-betaling", bedrag: gebied.jaartarief, geldigVan: `${jaar}-01-01T00:00:00.000Z`, geldigTot: `${jaar}-12-31T23:59:59.000Z`, verlenging: true }),
      wekkers.annuleer(zaak, "verlengen"), wekkers.annuleer(zaak, "einde"),
      taak.klaar(zaak, "verlengen", nu),
    ]);
  }
  if (soort === "opgezegd" || soort === "vervallen") {
    if (!["actief", "wachtlijst", "wacht-op-betaling"].includes(v.status)) return weiger(`De vergunning is al ${v.status}.`);
    // Teruggave: hele maanden die nog over zijn.
    const gebied = stand(v.gebied);
    const over = v.status === "actief" ? restMaanden(nu) - 1 : 0;
    return klaar([
      wijzig(zaak, { status: soort === "opgezegd" ? "beeindigd" : "vervallen", beeindigd: nu, reden: d.reden || "", vorigeStatus: v.status,
        teruggave: Math.round((gebied.jaartarief * over) / 12) }),
      wekkers.annuleer(zaak, "verlengen"), wekkers.annuleer(zaak, "einde"),
    ]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const e = i.event, s = i.stand;
  if (!s) return null;
  if (e.type === "nl.vng.betalingen.betaling.voldaan") {
    if (s.door !== "urn:openevents:module:" + MODULE) return null;
    return { handelingen: [{ type: h("betaald"), subject: s.zaak, data: {} }] };
  }
  if (e.type === "nl.vng.verhuizing.verhuizing.verwerkt") {
    // s is de verhuizing: wie verhuisde, en waarheen.
    // Binnen hetzelfde gebied blijft de vergunning; daarbuiten vervalt ze.
    const naar = stand(s.naar);
    const uit = [];
    for (const persoon of s.verhuizers)
      for (const v of query(T, en(eq("persoon", persoon), inLijst("status", [...ACTIEF, "wachtlijst"]))))
        if (!naar || naar.parkeergebied !== v.gebied)
          uit.push({ type: h("vervallen"), subject: v._meta.subject, data: { reden: "Verhuisd naar buiten het vergunningsgebied" } });
    return { handelingen: uit };
  }
  const zaak = e.subject, soort = soortVan(e.type, P);
  const betaal = () => ({ type: "nl.vng.betalingen.betaling.gevraagd", subject: `${zaak}/betaling/${tijd.datum(i.nu)}`,
    data: { zaak, voor: s.houder, bedrag: s.bedrag, omschrijving: `parkeervergunning ${s.kenteken} tot ${tijd.leesbaar(s.geldigTot)}` } });
  if ((soort === "aangevraagd" || soort === "aangeboden" || soort === "verlengd") && s.status === "wacht-op-betaling") {
    const uit = [betaal()];
    if (soort === "aangeboden")
      uit.push(verstuur(zaak, "aangeboden", s.houder, "Er is een parkeervergunning voor u",
        `U stond op de wachtlijst. Betaal ${euro(s.bedrag)} binnen twee weken, dan is de vergunning voor ${s.kenteken} van u.`, i.nu));
    return { handelingen: uit };
  }
  if (soort === "aangevraagd" && s.status === "wachtlijst") {
    const voor = query(T, en(eq("gebied", s.gebied), eq("status", "wachtlijst"))).filter((x) => x.aangevraagd <= s.aangevraagd).length;
    return { handelingen: [verstuur(zaak, "wachtlijst", s.houder, "U staat op de wachtlijst",
      `Het gebied is vol. U staat op plek ${voor} van de wachtlijst.`, i.nu)] };
  }
  if (soort === "opgezegd" || soort === "vervallen") {
    const uit = [];
    // Teruggave, als er betaald was.
    if (s.teruggave > 0) {
      const b = query("nl.vng.betalingen.betaling", en(eq("zaak", zaak), eq("status", "betaald")));
      const laatste = b.sort((x, y) => (x.betaaldOp < y.betaaldOp ? 1 : -1))[0];
      if (laatste) uit.push({ type: "nl.vng.betalingen.betaling.terugbetaald", subject: laatste._meta.subject, data: { bedrag: Math.min(s.teruggave, laatste.bedrag), reden: soort } });
    }
    if (soort === "vervallen")
      uit.push(verstuur(zaak, "vervallen", s.houder, "Uw parkeervergunning is vervallen", `${s.reden}. ${s.teruggave ? `U krijgt ${euro(s.teruggave)} terug.` : ""}`, i.nu));
    // Kwam er een plek vrij: de eerste op de wachtlijst.
    if (s.vorigeStatus === "actief") {
      const wacht = query(T, en(eq("gebied", s.gebied), eq("status", "wachtlijst")), { sort: [{ field: "aangevraagd" }], pageSize: 1 });
      if (wacht.length) uit.push({ type: h("aangeboden"), subject: wacht[0]._meta.subject, data: {} });
    }
    return { handelingen: uit };
  }
  return null;
}

function wekker(i) {
  const w = i.wekker, v = i.stand;
  if (!v || v.status !== "actief") return null;
  if (w.naam === "verlengen")
    return { handelingen: [taak.handeling(taak.open(w.zaak, "verlengen", {
      titel: `Verleng uw parkeervergunning (${v.kenteken})`, voor: v.houder, handeling: h("verlengd"), deadline: v.geldigTot,
    }, i.nu))] };
  if (w.naam === "einde")
    return { handelingen: [{ type: h("vervallen"), subject: w.zaak, data: { reden: "niet verlengd" } }] };
  return null;
}

function mogelijk(i) {
  const v = i.stand;
  if (!v) return [h("aangevraagd")];
  const uit = [];
  if (["actief", "wachtlijst", "wacht-op-betaling"].includes(v.status)) uit.push(h("kenteken-gewijzigd"), h("opgezegd"));
  if (v.status === "actief" && i.nu >= tijd.weken(v.geldigTot, -4)) uit.push(h("verlengd"));
  return uit;
}

// Voorinvullen: het adres uit de BRP (vast) en, als er één auto op uw naam staat, het
// kenteken uit de RDW.
function vraag(i) {
  if (i.vraag !== "voorinvullen") return { fout: "Onbekende vraag." };
  const p = persoonVan(i.actor.id);
  const antwoorden = {}, bronnen = {};
  const adres = p && p.adres && stand(p.adres);
  if (adres) { antwoorden.adres = bag.alsAdres(adres); bronnen["/adres"] = { bron: "BRP", wijzigbaar: false }; }
  const autos = query("nl.vng.basisregistraties.voertuig", null).filter((v) => v.houder === i.actor.id || v.berijder === i.actor.id);
  if (autos.length === 1) { antwoorden.kenteken = autos[0].kenteken; bronnen["/kenteken"] = { bron: "RDW", wijzigbaar: true }; }
  return { antwoorden, bronnen };
}
