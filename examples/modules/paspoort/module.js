// Paspoort of identiteitskaart aanvragen (Paspoortwet, Paspoortuitvoeringsregeling).
//
// 1. De inwoner bereidt online voor en kiest een afspraak. De module rekent de leges
//    uit (leeftijd, soort, spoed) en vraagt de betaling bij de module betaling.
// 2. Betaald: de afspraak staat. Aan de balie legt burgerzaken identiteit, pasfoto en
//    vingerafdrukken vast; dan gaat de aanvraag naar de producent.
// 3. De producent levert (normaal binnen 5 werkdagen, spoed de volgende werkdag).
// 4. De inwoner haalt het op binnen drie maanden; anders wordt het vernietigd.
//
// Voorbeeldtarieven (centen), niet de echte tarieven van een bepaald jaar.

const P = "nl.vng.reisdocumenten.aanvraag.";
const LEGES = {
  paspoort: { volwassen: 8470, minderjarig: 6195 },
  identiteitskaart: { volwassen: 8015, minderjarig: 4605 },
};
const SPOED = 5825;
const h = (s) => P + s;

function persoonVan(actorId) {
  const r = query("nl.vng.basisregistraties.persoon", { op: "=", args: [{ property: "actor" }, actorId] });
  return r && r.length ? r[0] : null;
}

function leeftijd(geboortedatum, nu) {
  const g = new Date(geboortedatum), n = new Date(nu);
  let j = n.getUTCFullYear() - g.getUTCFullYear();
  if (n.getUTCMonth() < g.getUTCMonth() || (n.getUTCMonth() === g.getUTCMonth() && n.getUTCDate() < g.getUTCDate())) j--;
  return j;
}

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, a = i.stand, nu = i.nu, zaak = e.subject;
  const soort = soortVan(e.type, P);

  if (soort === "voorbereid") {
    if (a) return weiger("Deze aanvraag bestaat al.");
    const p = persoonVan(i.actor.id);
    if (!p) return weiger("U staat niet ingeschreven in deze gemeente; vraag uw document aan in de gemeente waar u woont.");
    const open = query("nl.vng.reisdocumenten.aanvraag",
      `aanvrager = '${i.actor.id}' AND soort = '${d.soort}' AND status IN ('voorbereid', 'betaald', 'aangevraagd', 'geleverd')`);
    if (open.length) return weiger(`U heeft al een lopende aanvraag voor een ${d.soort}.`);
    if (d.afspraak <= nu) return weiger("De afspraak moet in de toekomst liggen.");
    if (!tijd.isWerkdag(d.afspraak)) return weiger(`Op ${tijd.leesbaar(d.afspraak)} is het gemeentehuis dicht. Kies een werkdag.`);
    const jaren = leeftijd(p.geboortedatum, nu);
    const minderjarig = jaren < 18;
    const leges = LEGES[d.soort][minderjarig ? "minderjarig" : "volwassen"] + (d.spoed ? SPOED : 0);
    const meenemen = ["een pasfoto van minder dan zes maanden oud", "uw huidige paspoort of identiteitskaart"];
    if (minderjarig) meenemen.push("toestemming van beide ouders (en hun identiteitsbewijs)");
    return klaar([
      maak(zaak, "nl.vng.reisdocumenten.aanvraag", {
        aanvrager: i.actor.id, soort: d.soort, spoed: !!d.spoed, minderjarig, leges,
        status: "voorbereid", afspraak: d.afspraak, team: "burgerzaken",
        geldigTot: tijd.datum(tijd.jaren(nu, minderjarig ? 5 : 10)),
      }),
      taak.open(zaak, "afspraak", {
        titel: `Kom naar uw afspraak op ${tijd.leesbaar(d.afspraak)}`, voor: i.actor.id,
        toelichting: "Neem mee: " + meenemen.join("; ") + ".", deadline: d.afspraak,
      }, nu),
      wekkers.zet(zaak, "afspraak", tijd.dagen(d.afspraak, 1)),
    ]);
  }
  if (!a) return weiger("Deze aanvraag bestaat niet.");

  if (soort === "betaald") {
    if (a.status !== "voorbereid") return weiger("Er wacht geen betaling.");
    return klaar([wijzig(zaak, { status: "betaald" })]);
  }
  if (soort === "aangevraagd") {
    if (a.status === "voorbereid") return weiger("De leges zijn nog niet betaald.");
    if (a.status !== "betaald") return weiger(`De aanvraag is al ${a.status}.`);
    if (!d.identiteitVastgesteld) return weiger("Zonder vastgestelde identiteit kan er geen aanvraag naar de producent (Paspoortwet art. 28).");
    if (!d.pasfotoGoedgekeurd) return weiger("De pasfoto voldoet niet; vraag een nieuwe.");
    if (a.soort === "paspoort" && !a.minderjarig && !d.vingerafdrukken)
      return weiger("Voor een paspoort zijn vingerafdrukken nodig.");
    const levering = tijd.eindeDag(tijd.werkdagen(nu, a.spoed ? 1 : 5));
    return klaar([
      wijzig(zaak, { status: "aangevraagd", levering, biometrie: { vingerafdrukken: !!d.vingerafdrukken, handtekening: !!d.handtekening, door: i.actor.id, op: nu } }),
      taak.klaar(zaak, "afspraak", nu),
      wekkers.annuleer(zaak, "afspraak"),
      wekkers.zet(zaak, "levering", tijd.werkdagen(levering, 1)),
    ]);
  }
  if (soort === "geleverd") {
    if (a.status !== "aangevraagd") return weiger("Er wordt niets verwacht voor deze aanvraag.");
    const ophalenVoor = tijd.eindeDag(tijd.maanden(nu, 3));
    return klaar([
      wijzig(zaak, { status: "geleverd", documentnummer: d.documentnummer, ophalenVoor }),
      wekkers.annuleer(zaak, "levering"),
      wekkers.zet(zaak, "ophalen", ophalenVoor),
      taak.open(zaak, "ophalen", {
        titel: `Haal uw ${a.soort} op`, voor: a.aanvrager, deadline: ophalenVoor,
        toelichting: "Neem uw oude document mee; dat maken we ongeldig.",
      }, nu),
    ]);
  }
  if (soort === "uitgereikt") {
    if (a.status !== "geleverd") return weiger("Er ligt niets klaar om uit te reiken.");
    if (!d.identiteitGecontroleerd) return weiger("Reik pas uit na controle van de identiteit.");
    return klaar([
      wijzig(zaak, { status: "uitgereikt", uitgereikt: nu, oudDocumentIngeleverd: !!d.oudDocumentIngeleverd }),
      taak.klaar(zaak, "ophalen", nu),
      wekkers.annuleer(zaak, "ophalen"),
    ]);
  }
  if (soort === "ingetrokken") {
    if (!["voorbereid", "betaald"].includes(a.status))
      return weiger("Intrekken kan tot de aanvraag bij de producent ligt.");
    return klaar([wijzig(zaak, { status: "ingetrokken", vorigeStatus: a.status }), taak.vervalt(zaak, "afspraak"), wekkers.annuleer(zaak, "afspraak")]);
  }
  if (soort === "vernietigd") {
    if (a.status !== "geleverd") return weiger("Niets om te vernietigen.");
    return klaar([wijzig(zaak, { status: "vernietigd" }), taak.vervalt(zaak, "ophalen")]);
  }
  if (soort === "verlopen") {
    if (!["voorbereid", "betaald"].includes(a.status)) return weiger("Niets te laten verlopen.");
    return klaar([wijzig(zaak, { status: "verlopen" }), taak.vervalt(zaak, "afspraak")]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const e = i.event, s = i.stand;
  if (!s) return null;
  // Betaald bij de module betaling: alleen als wij erom vroegen.
  if (e.type === "nl.vng.betalingen.betaling.voldaan") {
    if (s.door !== "urn:openevents:module:" + MODULE) return null;
    return { handelingen: [{ type: h("betaald"), subject: s.zaak, data: {} }] };
  }
  const zaak = e.subject;
  const soort = soortVan(e.type, P);
  if (soort === "voorbereid")
    return { handelingen: [
      { type: "nl.vng.betalingen.betaling.gevraagd", subject: `${zaak}/betaling/leges`, data: {
        zaak, voor: s.aanvrager, bedrag: s.leges, termijnDagen: Math.max(1, tijd.verschilDagen(i.nu, s.afspraak)),
        omschrijving: `leges ${s.soort}${s.spoed ? " (spoed)" : ""}`,
      } },
      verstuur(zaak, "bevestiging", s.aanvrager, `Uw afspraak voor een ${s.soort}`,
        `U heeft een afspraak op ${tijd.leesbaar(s.afspraak)}. Betaal vooraf ${euro(s.leges)}.`, i.nu),
    ] };
  if (soort === "geleverd")
    return { handelingen: [verstuur(zaak, "klaar", s.aanvrager, `Uw ${s.soort} ligt klaar`,
      `U kunt uw ${s.soort} ophalen tot ${tijd.leesbaar(s.ophalenVoor)}. Daarna wordt het vernietigd en moet u opnieuw aanvragen.`, i.nu)] };
  if (soort === "ingetrokken" && s.vorigeStatus === "betaald")
    return { handelingen: [{ type: "nl.vng.betalingen.betaling.terugbetaald", subject: `${zaak}/betaling/leges`,
      data: { bedrag: s.leges, reden: "aanvraag ingetrokken" } }] };
  if (soort === "ingetrokken")
    return { handelingen: [{ type: "nl.vng.betalingen.betaling.geannuleerd", subject: `${zaak}/betaling/leges`, data: { reden: "aanvraag ingetrokken" } }] };
  return null;
}

function wekker(i) {
  const w = i.wekker, a = i.stand;
  if (!a) return null;
  if (w.naam === "afspraak" && ["voorbereid", "betaald"].includes(a.status))
    return { handelingen: [{ type: h("verlopen"), subject: w.zaak, data: {} },
      verstuur(w.zaak, "niet-verschenen", a.aanvrager, "U was niet bij uw afspraak",
        `U had een afspraak op ${tijd.leesbaar(a.afspraak)}. Maak een nieuwe afspraak als u uw ${a.soort} nog nodig heeft.`, i.nu)] };
  if (w.naam === "levering" && a.status === "aangevraagd")
    return { handelingen: [verstuur(w.zaak, "levering-te-laat", "team:burgerzaken", "Levering te laat",
      `De ${a.soort} van aanvraag ${w.zaak} had ${tijd.leesbaar(a.levering)} geleverd moeten zijn. Navragen bij de producent.`, i.nu)] };
  if (w.naam === "ophalen" && a.status === "geleverd")
    return { handelingen: [{ type: h("vernietigd"), subject: w.zaak, data: {} },
      verstuur(w.zaak, "vernietigd", a.aanvrager, `Uw ${a.soort} is vernietigd`,
        `U heeft uw ${a.soort} niet binnen drie maanden opgehaald. We hebben het vernietigd.`, i.nu)] };
  return null;
}

function mogelijk(i) {
  const a = i.stand;
  if (!a) return [h("voorbereid")];
  return {
    voorbereid: [h("ingetrokken")],
    betaald: [h("aangevraagd"), h("ingetrokken")],
    aangevraagd: [h("geleverd")],
    geleverd: [h("uitgereikt")],
  }[a.status] || [];
}
