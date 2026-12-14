// Verhuizing doorgeven (Wet BRP).
//
// - Termijn (art. 2.43): ten vroegste vier weken voor de verhuizing, uiterlijk vijf
//   dagen erna.
// - Voor wie (art. 2.49): jezelf, je partner en je minderjarige kinderen.
// - Inwoning: woont er al iemand anders, dan geeft die toestemming (of de gemeente
//   onderzoekt). Komen er meer dan zes mensen te wonen, dan volgt een adresonderzoek.
// - Verwerken: op de verhuisdatum past de module de personen in de basisregistratie
//   aan. Andere modules reageren op nl.vng.verhuizing.verhuizing.verwerkt.

const P = "nl.vng.verhuizing.verhuizing.";
const T = "nl.vng.verhuizing.verhuizing";
const PERSOON = "nl.vng.basisregistraties.persoon";
const h = (s) => P + s;
const MAX_BEWONERS = 6;

const persoonVan = brp.persoon;

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, v = i.stand, nu = i.nu, zaak = e.subject;
  const soort = soortVan(e.type, P);
  const vandaag = tijd.datum(nu);

  if (soort === "aangegeven") {
    if (v) return weiger("Deze aangifte bestaat al.");
    const ik = persoonVan(i.actor.id);
    if (!ik) return weiger("U staat niet in de basisregistratie van deze gemeente. Verhuist u van buiten de gemeente, geef het dan ook hier door; dat kan nog niet in deze demo.");
    const adres = bag.zoek(d.naar);
    if (!adres) return weiger("Dit adres kennen we niet (BAG). Controleer postcode, huisnummer en toevoeging.");
    if (adres._meta.subject === ik.adres) return weiger("U woont al op dit adres.");
    const naar = adres._meta.subject;
    if (d.datum > tijd.datum(tijd.weken(nu, 4))) return weiger("U kunt uw verhuizing ten vroegste vier weken van tevoren doorgeven.");
    if (d.datum < tijd.datum(tijd.dagen(nu, -5))) return weiger("U bent te laat: geef een verhuizing uiterlijk vijf dagen erna door. Neem contact op met de gemeente.");
    const gezin = [ik.partner, ...(ik.kinderen || [])].filter(Boolean);
    // De gezinsleden met een vinkje.
    const mee = (d.meeverhuizers || []).filter((m) => m.verhuistMee).map((m) => m.persoon);
    const vreemd = mee.filter((p) => !gezin.includes(p));
    if (vreemd.length) return weiger("U kunt alleen uw partner en kinderen meeverhuizen; anderen geven het zelf door.");
    const verhuizers = [ik._meta.subject, ...mee];
    const personen = verhuizers.map((p) => (p === ik._meta.subject ? ik : stand(p)));
    // Wie woont er al?
    const bewoners = query(PERSOON, { op: "=", args: [{ property: "adres" }, naar] })
      .filter((p) => !verhuizers.includes(p._meta.subject));
    const basis = {
      aangever: i.actor.id, verhuizers, verhuizerActors: personen.map((p) => p.actor), naar,
      van: ik.adres || null, datum: d.datum,
    };
    if (bewoners.length + verhuizers.length > MAX_BEWONERS)
      return klaar([
        maak(zaak, T, { ...basis, status: "in-onderzoek", reden: `${bewoners.length + verhuizers.length} bewoners op één adres` }),
        taak.open(zaak, "onderzoek", { titel: `Adresonderzoek ${adres.straat} ${adres.huisnummer}`, team: "burgerzaken", handeling: h("onderzocht"), deadline: tijd.weken(nu, 2) }, nu),
      ]);
    if (bewoners.length) {
      // De oudste bewoner geeft toestemming.
      const hoofd = bewoners.sort((a, b) => (a.geboortedatum < b.geboortedatum ? -1 : 1))[0];
      return klaar([
        maak(zaak, T, { ...basis, status: "wacht-op-toestemming", toestemmingVan: hoofd.actor }),
        taak.open(zaak, "toestemming", {
          titel: `Geef toestemming: ${ik.naam} komt bij u wonen`, voor: hoofd.actor,
          handeling: h("toestemming-gegeven"), deadline: tijd.weken(nu, 2),
        }, nu),
        wekkers.zet(zaak, "toestemming", tijd.weken(nu, 2)),
      ]);
    }
    return gepland(zaak, basis, nu, true);
  }
  if (!v) return weiger("Deze aangifte bestaat niet.");

  if (soort === "toestemming-gegeven") {
    if (v.status !== "wacht-op-toestemming") return weiger("Er wordt geen toestemming gevraagd.");
    return gepland(zaak, null, nu, false, [taak.klaar(zaak, "toestemming", nu), wekkers.annuleer(zaak, "toestemming")], v);
  }
  if (soort === "toestemming-geweigerd") {
    if (v.status !== "wacht-op-toestemming") return weiger("Er wordt geen toestemming gevraagd.");
    return klaar([
      wijzig(zaak, { status: "in-onderzoek", reden: "Geen toestemming van de bewoner" + (d.reden ? ": " + d.reden : "") }),
      taak.klaar(zaak, "toestemming", nu), wekkers.annuleer(zaak, "toestemming"),
      taak.open(zaak, "onderzoek", { titel: "Adresonderzoek: bewoner gaf geen toestemming", team: "burgerzaken", handeling: h("onderzocht"), deadline: tijd.weken(nu, 2) }, nu),
    ]);
  }
  if (soort === "onderzocht") {
    if (v.status !== "in-onderzoek") return weiger("Er loopt geen onderzoek.");
    if (d.uitkomst === "afgewezen")
      return klaar([wijzig(zaak, { status: "afgewezen", reden: d.toelichting || v.reden }), taak.klaar(zaak, "onderzoek", nu)]);
    return gepland(zaak, null, nu, false, [taak.klaar(zaak, "onderzoek", nu)], v);
  }
  if (soort === "verwerkt") {
    if (v.status !== "gepland") return weiger("Deze aangifte is niet klaar om te verwerken.");
    // De basisregistratie: elk van de verhuizers woont vanaf de verhuisdatum op het nieuwe adres.
    return klaar([
      wijzig(zaak, { status: "verwerkt", verwerkt: nu }),
      ...v.verhuizers.map((p) => wijzig(p, { adres: v.naar, sinds: v.datum })),
    ]);
  }
  if (soort === "ingetrokken") {
    if (["verwerkt", "afgewezen", "ingetrokken"].includes(v.status)) return weiger(`De aangifte is al ${v.status}.`);
    return klaar([wijzig(zaak, { status: "ingetrokken" }), wekkers.annuleer(zaak, "verhuisdatum")]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

// Gepland: op de verhuisdatum verwerken (wekker); ligt die al achter ons, dan meteen
// (via reageer). `nieuw` maakt de aangifte, anders wordt de bestaande bijgewerkt.
function gepland(zaak, basis, nu, nieuw, extra, v) {
  const datum = basis ? basis.datum : v.datum;
  const commits = [
    nieuw ? maak(zaak, T, { ...basis, status: "gepland" }) : wijzig(zaak, { status: "gepland" }),
    ...(extra || []),
  ];
  if (datum > tijd.datum(nu)) commits.push(wekkers.zet(zaak, "verhuisdatum", datum + "T00:00:00.000Z"));
  return klaar(commits);
}

function reageer(i) {
  const e = i.event, v = i.stand, zaak = e.subject;
  if (!v) return null;
  const soort = soortVan(e.type, P);
  const uit = [];
  // Is de verhuisdatum al voorbij en is alles rond: meteen verwerken.
  if (v.status === "gepland" && v.datum <= tijd.datum(i.nu) && soort !== "verwerkt")
    uit.push({ type: h("verwerkt"), subject: zaak, data: {} });
  if (soort === "aangegeven" && v.status === "gepland")
    uit.push(verstuur(zaak, "ontvangen", v.aangever, "Uw verhuizing is doorgegeven",
      `We verwerken uw nieuwe adres op ${tijd.leesbaar(v.datum)}.`, i.nu));
  if (soort === "aangegeven" && v.status === "wacht-op-toestemming")
    uit.push(verstuur(zaak, "toestemming-gevraagd", v.aangever, "We vragen toestemming",
      "Op uw nieuwe adres woont al iemand. We vragen die persoon om toestemming; daarna verwerken we uw verhuizing.", i.nu));
  if (soort === "aangegeven" && v.status === "in-onderzoek")
    uit.push(verstuur(zaak, "onderzoek", v.aangever, "We onderzoeken uw nieuwe adres",
      "We bekijken eerst of de inschrijving op dit adres klopt. U hoort binnen twee weken van ons.", i.nu));
  if (soort === "verwerkt")
    for (const a of v.verhuizerActors.filter(Boolean))
      uit.push(verstuur(zaak, "verwerkt-" + a.split("/").pop(), a, "Uw nieuwe adres staat in de basisregistratie",
        `Vanaf ${tijd.leesbaar(v.datum)} staat u ingeschreven op uw nieuwe adres. Organisaties die dat nodig hebben, krijgen het vanzelf door.`, i.nu));
  if (soort === "onderzocht" && v.status === "afgewezen")
    uit.push(verstuur(zaak, "afgewezen", v.aangever, "We schrijven u niet in op dit adres", v.reden || "", i.nu));
  return uit.length ? { handelingen: uit } : null;
}

function wekker(i) {
  const w = i.wekker, v = i.stand;
  if (!v) return null;
  if (w.naam === "verhuisdatum" && v.status === "gepland") return { handelingen: [{ type: h("verwerkt"), subject: w.zaak, data: {} }] };
  if (w.naam === "toestemming" && v.status === "wacht-op-toestemming")
    return { handelingen: [{ type: h("toestemming-geweigerd"), subject: w.zaak, data: { reden: "geen antwoord binnen twee weken" } }] };
  return null;
}

function mogelijk(i) {
  const v = i.stand;
  if (!v) return [h("aangegeven")];
  const uit = [];
  if (v.status === "wacht-op-toestemming") uit.push(h("toestemming-gegeven"), h("toestemming-geweigerd"));
  if (v.status === "in-onderzoek") uit.push(h("onderzocht"));
  if (!["verwerkt", "afgewezen", "ingetrokken"].includes(v.status)) uit.push(h("ingetrokken"));
  return uit;
}

// Voorinvullen: het huidige adres (vast, uit de BRP) en de partner en kinderen die mee
// kunnen verhuizen (met een vinkje, aan voor wie nu op hetzelfde adres woont).
function vraag(i) {
  if (i.vraag !== "voorinvullen") return { fout: "Onbekende vraag." };
  const ik = brp.persoon(i.actor.id);
  if (!ik) return { antwoorden: {}, bronnen: {} };
  const antwoorden = {}, bronnen = {};
  const nu = bag.alsAdres(ik.adres && stand(ik.adres));
  if (nu) { antwoorden.huidigAdres = nu; bronnen["/huidigAdres"] = { bron: "BRP", wijzigbaar: false }; }
  const gezin = [ik.partner, ...(ik.kinderen || [])].filter(Boolean).map(stand).filter(Boolean);
  if (gezin.length) {
    antwoorden.meeverhuizers = gezin.map((p) => ({ persoon: p._meta.subject, naam: p.naam, geboortedatum: p.geboortedatum, verhuistMee: p.adres === ik.adres }));
    gezin.forEach((_, n) => {
      bronnen[`/meeverhuizers/${n}/persoon`] = { bron: "BRP", wijzigbaar: false };
      bronnen[`/meeverhuizers/${n}/naam`] = { bron: "BRP", wijzigbaar: false };
    });
    bronnen["/meeverhuizers"] = { bron: "BRP", wijzigbaar: true, vasteLijst: true };
  }
  return { antwoorden, bronnen };
}
