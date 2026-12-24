// Afval: grofvuil laten ophalen, een pas per huishouden en de milieustraat.
//
// Grofvuil: kies een dag met plek, geef op wat er staat, wijzig tot de avond ervoor. Wat niet mee
// mag, hoort de inwoner meteen, met waar het wel heen kan. Staat het er na vijf uur nog, dan
// meldt de inwoner dat en komt er een nieuwe afspraak met voorrang.
// Pas: een per adres. Verhuist de houder, dan vervalt ze. Een nieuwe pas blokkeert de oude.
// Milieustraat: elk bezoek telt; vanaf het vierde per jaar geldt een tarief.
//
// Bronnen: denhaag.nl over grofvuil; uitvraag milieupas Peel en Maas (TenderNed 368155).
// VOORBEELDWAARDEN: plekken per dag, gratis bezoeken, tarief.

const P = "nl.vng.afval.", K = P + "pas", Z = P + "afspraak", B = P + "bezoek", TEAM = "afval";
const k_ = (s) => K + "." + s, z = (s) => Z + "." + s;
const REGEL = { perDag: 3, maxLengte: 150, vooruit: 60, gratisBezoeken: 3, tarief: 1500, klaarUur: 17 };
const WAAR = {
  meubels: "ophalen", matrassen: "ophalen", witgoed: "ophalen", elektronica: "ophalen", tuinafval: "ophalen", vloerbedekking: "ophalen", hout: "ophalen", metaal: "ophalen",
  bouwafval: "milieustraat", autobanden: "milieustraat", chemisch: "milieustraat", asbest: "melden",
};
const UITLEG = { ophalen: "We halen dit gratis op. Maak een afspraak.", milieustraat: "Dit halen we niet op. Breng het naar de milieustraat en neem uw pas mee.", melden: "Breek asbest niet zelf af. Doe eerst een sloopmelding. Daarna hoort u waar het heen kan." };
const vol = (dag) => query(Z, `datum = '${dag}' AND status = 'gepland'`, { pageSize: 100 }).length >= REGEL.perDag;
const kan = (dag, nu) => (dag <= tijd.datum(nu) ? "Kies een dag vanaf morgen." : dag > tijd.datum(tijd.dagen(nu, REGEL.vooruit)) ? "Zo ver vooruit kan nog niet." : !tijd.isWerkdag(dag + "T00:00:00.000Z") ? "We halen op van maandag tot en met vrijdag." : vol(dag) ? "Deze dag is vol. Kies een andere dag." : null);
const adres = (id) => { const a = id && stand(id); return a ? bag.leesbaar(a) || id : id; };

function verwerk(i) {
  const e = i.handeling, d = e.data || {}, s = i.stand, nu = i.nu, id = e.subject, ik = i.actor.id;
  if (e.type.startsWith(K + ".")) {
    const soort = soortVan(e.type, K + ".");
    if (soort === "aangevraagd") {
      const p = brp.persoon(ik);
      if (s) return weiger("Deze pas bestaat al.");
      if (!p || !p.adres) return weiger("U staat niet ingeschreven op een adres in deze gemeente.");
      const oud = query(K, `adres = '${p.adres}' AND status = 'actief'`)[0];
      if (oud && !d.verloren) return weiger("Op dit adres is al een pas. Is die weg? Vraag dan een nieuwe aan.");
      return klaar([maak(id, K, { nummer: { $counter: "AP-{n:7}" }, houder: ik, adres: p.adres, uitgegeven: nu, ...(oud ? { vervangt: oud._meta.subject } : {}), status: "actief", team: TEAM }), oud ? wijzig(oud._meta.subject, { status: "geblokkeerd", reden: "verloren", afgesloten: nu }) : null]);
    }
    if (!s) return weiger("Deze pas bestaat niet.");
    if (s.status !== "actief") return weiger("Deze pas werkt al niet meer.");
    return klaar([wijzig(id, { status: soort === "vervallen" ? "vervallen" : "geblokkeerd", reden: soort === "vervallen" ? "verhuisd" : d.reden, afgesloten: nu })]);
  }
  if (e.type === B + ".geregistreerd") {
    const p = query(K, `nummer = '${d.pas}'`)[0], jaar = Number(nu.slice(0, 4));
    if (s) return weiger("Dit bezoek is al geregistreerd.");
    if (!p) return weiger("Deze pas kennen we niet.");
    if (p.status !== "actief") return weiger("Deze pas is geblokkeerd of vervallen.");
    if (d.soorten.some((x) => x.soort === "asbest") ) return weiger("Asbest mag alleen na een sloopmelding, luchtdicht verpakt.");
    const n = query(B, `pas = '${p._meta.subject}' AND jaar = ${jaar}`, { pageSize: 1000 }).length + 1;
    return klaar([maak(id, B, { pas: p._meta.subject, houder: p.houder, jaar, nummerDitJaar: n, soorten: d.soorten, kosten: n > REGEL.gratisBezoeken ? REGEL.tarief : 0, op: nu })]);
  }
  const soort = soortVan(e.type, Z + ".");
  if (soort === "gemaakt") {
    if (s) return weiger("Deze afspraak bestaat al.");
    const p = brp.persoon(ik), fout = d.spullen.find((x) => WAAR[x.soort] !== "ophalen"), groot = d.spullen.find((x) => x.lengteCm > REGEL.maxLengte), dag = kan(d.datum, nu);
    if (!p || !p.adres) return weiger("U staat niet ingeschreven op een adres in deze gemeente.");
    if (fout) return weiger(`${fout.soort}: ${UITLEG[WAAR[fout.soort]]}`);
    if (groot) return weiger(`Maak spullen kleiner dan ${REGEL.maxLengte} centimeter.`);
    if (dag) return weiger(dag);
    return klaar([maak(id, Z, { nummer: { $counter: "GV-{jaar}-{n:5}" }, inwoner: ik, adres: p.adres, datum: d.datum, spullen: d.spullen, status: "gepland", team: TEAM }), wekkers.zet(id, "herinnering-" + d.datum, d.datum + "T00:00:00.000Z" > tijd.dagen(nu, 1) ? tijd.dagen(d.datum + "T15:00:00.000Z", -1) : nu)]);
  }
  if (!s) return weiger("Deze afspraak bestaat niet.");
  if (soort === "gemist-gemeld") {
    const na = `${s.datum}T${REGEL.klaarUur}:00:00.000Z`;
    if (nu < na) return weiger("We rijden nog. Meld het na vijf uur.");
    if (s.status === "geannuleerd" || s.gemistGemeld) return weiger("Dit is al gemeld of afgezegd.");
    return klaar([wijzig(id, { gemistGemeld: nu, status: "niet-opgehaald" }), taak.open(id, "alsnog", { titel: "Grofvuil staat er nog: vandaag of morgen ophalen", team: TEAM, deadline: tijd.eindeDag(tijd.werkdagen(nu, 1)), prioriteit: "hoog" }, nu)]);
  }
  if (soort === "afgehandeld") {
    if (s.status === "geannuleerd" || s.status === "opgehaald") return weiger("Deze afspraak is al afgerond.");
    if (!d.opgehaald && !d.reden) return weiger("Kies waarom het niet is opgehaald.");
    return klaar([wijzig(id, { status: d.opgehaald ? "opgehaald" : "niet-opgehaald", ...(d.reden && !d.opgehaald ? { reden: d.reden } : {}), afgesloten: nu }), d.opgehaald ? taak.klaar(id, "alsnog", nu) : null]);
  }
  if (s.status !== "gepland") return weiger("Deze afspraak is al afgerond.");
  if (tijd.datum(nu) >= s.datum) return weiger("Wijzigen of afzeggen kan tot en met de dag ervoor.");
  if (soort === "geannuleerd") return klaar([wijzig(id, { status: "geannuleerd", afgesloten: nu }), wekkers.annuleer(id, "herinnering-" + s.datum)]);
  if (soort === "gewijzigd") {
    const dag = kan(d.datum, nu);
    if (dag) return weiger(dag);
    return klaar([wijzig(id, { datum: d.datum }), wekkers.annuleer(id, "herinnering-" + s.datum), wekkers.zet(id, "herinnering-" + d.datum, tijd.dagen(d.datum + "T15:00:00.000Z", -1))]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const e = i.event, s = i.stand, nu = i.nu, id = e.subject;
  if (!s) return null;
  if (e.type === "nl.vng.verhuizing.verhuizing.verwerkt") {
    const wie = [...new Set([s.aangever, ...(s.verhuizerActors || [])].filter(Boolean))];
    const passen = wie.flatMap((w) => query(K, `houder = '${w}' AND status = 'actief'`));
    return passen.length ? { handelingen: passen.map((p) => ({ type: k_("vervallen"), subject: p._meta.subject, data: {} })) } : null;
  }
  const klaarzetten = "Zet het na 22.00 uur de avond ervoor of voor 7.45 uur buiten, op de stoep.";
  if ([z("gemaakt"), z("gewijzigd")].includes(e.type)) return { handelingen: [verstuur(id, "afspraak-" + s.datum, s.inwoner, "We halen uw grofvuil op", `We komen op ${tijd.leesbaar(s.datum + "T00:00:00Z")} op ${adres(s.adres)}. ${klaarzetten} Wijzigen kan tot en met de dag ervoor.`, nu)] };
  if (e.type === z("afgehandeld") && s.status === "niet-opgehaald") return { handelingen: [verstuur(id, "niet-opgehaald", s.inwoner, "We konden uw grofvuil niet meenemen", `${{ "stond-er-niet": "Er stond niets buiten.", "verkeerd-afval": "Er stond afval bij dat we niet mogen meenemen.", "te-groot": "Het was te groot.", geblokkeerd: "We konden er niet bij." }[s.reden]} Haal het weer naar binnen en maak een nieuwe afspraak.`, nu)] };
  if (e.type === z("gemist-gemeld")) return { handelingen: [verstuur(id, "gemist", s.inwoner, "Sorry, we komen het alsnog halen", "Laat het buiten staan. We komen uiterlijk de volgende werkdag.", nu)] };
  if (e.type === k_("vervallen")) return { handelingen: [verstuur(id, "vervallen", s.houder, "Uw afvalpas werkt niet meer", "U bent verhuisd. Woont u nog in onze gemeente? Vraag een nieuwe pas aan voor uw nieuwe adres.", nu)] };
  if (e.type === B + ".geregistreerd" && s.kosten) return { handelingen: [{ type: "nl.vng.betalingen.betaling.gevraagd", subject: `${id}/betaling`, data: { zaak: id, voor: s.houder, bedrag: s.kosten, omschrijving: `milieustraat, bezoek ${s.nummerDitJaar} in ${s.jaar}`, termijnDagen: 30 } }] };
  return null;
}

function wekker(i) {
  const s = i.stand;
  if (!s || s.status !== "gepland" || i.wekker.naam !== "herinnering-" + s.datum) return null;
  return { handelingen: [verstuur(i.wekker.zaak, i.wekker.naam, s.inwoner, "Morgen halen we uw grofvuil op", "Zet het vanavond na 22.00 uur of morgen voor 7.45 uur buiten.", i.nu)] };
}

function mogelijk(i) {
  const s = i.stand, type = s && s._meta && s._meta.type;
  if (!s) return [k_("aangevraagd"), z("gemaakt"), B + ".geregistreerd"];
  if (type === K) return s.status === "actief" ? [k_("geblokkeerd")] : [];
  if (type !== Z) return [];
  return [...(s.status === "gepland" ? [...(tijd.datum(i.nu) < s.datum ? ["gewijzigd", "geannuleerd"] : []), "afgehandeld"] : s.gemistGemeld && !s.afgesloten ? ["afgehandeld"] : []), ...(i.nu >= `${s.datum}T${REGEL.klaarUur}:00:00.000Z` && !s.gemistGemeld && s.status !== "geannuleerd" ? ["gemist-gemeld"] : [])].map(z);
}

function vraag(i) {
  if (i.vraag === "wat-mag") return { soort: i.data.soort, waar: WAAR[i.data.soort], uitleg: UITLEG[WAAR[i.data.soort]] };
  if (i.vraag !== "dagen") return { fout: "Onbekende vraag." };
  const dagen = [];
  let dag = tijd.dagen(i.data.vanaf && i.data.vanaf > tijd.datum(i.nu) ? i.data.vanaf + "T00:00:00.000Z" : tijd.dagen(i.nu, 1), 0);
  for (let n = 0; n < 21 && dagen.length < 5; n++, dag = tijd.dagen(dag, 1)) if (!kan(tijd.datum(dag), i.nu)) dagen.push(tijd.datum(dag));
  return { dagen };
}
