// Leerplicht en verzuim (Leerplichtwet 1969).
//
// De school meldt verzuim. Vanaf zestien uur in vier weken moet dat (art. 21a); eerder mag
// ook. Meldingen over dezelfde leerling komen in een zaak. De leerplichtambtenaar
// onderzoekt en praat eerst; hulp gaat voor straf. Halt of proces-verbaal kan pas na een
// gesprek (of een uitnodiging waar niemand op kwam) en na een waarschuwing. Bij luxe
// verzuim is die waarschuwing niet nodig. Na herstel vier weken nazorg.
//
// Verlof: tot en met tien schooldagen per schooljaar beslist de directeur, daarboven de
// leerplichtambtenaar (art. 14). Vakantie telt alleen door het beroep van een ouder
// (art. 13a) en dan door de directeur.
//
// NIET: de wijziging van Stb. 2026, 428 (eerder signaal onder zestien uur). Die geldt pas
// vanaf een dag die bij koninklijk besluit wordt bepaald.
// VOORBEELDWAARDEN: oppakken binnen vijf werkdagen, nazorg, beslistermijn verlof.
// Verlof en Halt volgen de instructie van de regio Nijmegen (CVDR607016). TE VERIFIEREN: de
// wettekst van de artikelen 11 tot en met 14.

const P = "nl.vng.leerplicht.", Z = P + "verzuim", L = P + "verlof", TEAM = "leerplicht";
const z = (s) => Z + "." + s;
const REGEL = { urenPlicht: 16, oppakWerkdagen: 5, nazorgDagen: 28, verlofDirecteur: 10, verlofWeken: 6, haltVanaf: 12, pvLeerlingVanaf: 12, jongste: 5, oudste: 18 };
const leeftijd = (geb, nu) => { let n = Number(nu.slice(0, 4)) - Number(geb.slice(0, 4)); if (nu.slice(5, 10) < geb.slice(5, 10)) n--; return n; };
const ouders = (kind) => query("nl.vng.basisregistraties.persoon", null, { pageSize: 1000 }).filter((p) => (p.kinderen || []).includes(kind)).map((p) => p.actor);
const oudersVan = (kind) => { const o = ouders(kind); return { ...(o[0] ? { ouder1: o[0] } : {}), ...(o[1] ? { ouder2: o[1] } : {}) }; };

function verwerk(i) { return i.handeling.type.startsWith(L + ".") ? verlof(i) : verzuim(i); }

function verzuim(i) {
  const e = i.handeling, d = e.data || {}, v = i.stand, nu = i.nu, zaak = e.subject, soort = soortVan(e.type, Z + ".");
  if (soort === "gemeld") {
    const kind = stand(d.leerling), c = i.actor.claims;
    if (!kind || !kind.geboortedatum) return weiger("We vinden deze leerling niet in de BRP.");
    const jaar = leeftijd(kind.geboortedatum, nu);
    if (jaar < REGEL.jongste || jaar >= REGEL.oudste) return weiger("Deze leerling is niet leer- of kwalificatieplichtig.");
    if (d.tot < d.van) return weiger("Het eind ligt voor het begin.");
    if (d.soort === "absoluut" && c.rol === "school") return weiger("Absoluut verzuim (geen school) stelt de gemeente zelf vast.");
    if (d.uren < REGEL.urenPlicht && d.soort === "ongeoorloofd" && d.schoolActies.includes("geen")) return weiger("Onder zestien uur: praat eerst zelf met de leerling of de ouders.");
    const m = { van: d.van, tot: d.tot, uren: d.uren, soort: d.soort, schoolActies: d.schoolActies, op: nu, ...(d.toelichting ? { toelichting: d.toelichting } : {}) };
    if (v) {
      if (v.leerling !== d.leerling || (c.rol === "school" && v.school !== c.school)) return weiger("Deze zaak gaat over een andere leerling of school.");
      if (v.status === "afgesloten") return weiger("Deze zaak is afgesloten. Doe een nieuwe melding.");
      const terug = v.status === "hersteld";
      return klaar([wijzig(zaak, { meldingen: [...v.meldingen, m], uren: d.uren, soort: d.soort, wettelijk: v.wettelijk || d.uren >= REGEL.urenPlicht, ...(terug ? { status: "onderzoek" } : {}) }), terug ? wekkers.annuleer(zaak, "nazorg") : null]);
    }
    if (query(Z, { op: "=", args: [{ property: "leerling" }, d.leerling] }).some((x) => x.status !== "afgesloten")) return weiger("Er loopt al een zaak over deze leerling. Voeg de melding daaraan toe.");
    const voor = tijd.eindeDag(tijd.werkdagen(nu, REGEL.oppakWerkdagen));
    return klaar([
      maak(zaak, Z, { leerling: d.leerling, leerlingActor: kind.actor, ...oudersVan(d.leerling), geboortedatum: kind.geboortedatum, school: c.school || "gemeente", schoolNaam: c.schoolNaam || c.school || "Gemeente", meldingen: [m], uren: d.uren, soort: d.soort, wettelijk: d.uren >= REGEL.urenPlicht, gemeld: nu, oppakkenVoor: voor, status: "gemeld", team: TEAM, gesprekken: [], verwijzingen: [] }),
      taak.open(zaak, "oppakken", { titel: "Melding van een school oppakken", team: TEAM, handeling: z("opgepakt"), deadline: voor, prioriteit: d.soort === "zorgelijk" || d.uren >= 40 ? "hoog" : "normaal" }, nu),
      wekkers.zet(zaak, "oppakken", voor),
    ]);
  }
  if (!v) return weiger("Deze zaak bestaat niet.");
  if (v.status === "afgesloten") return weiger("Deze zaak is afgesloten.");
  if (soort === "opgepakt") {
    if (v.status !== "gemeld") return weiger("Deze zaak is al opgepakt.");
    return klaar([wijzig(zaak, { status: "onderzoek", behandelaar: i.actor.id }), taak.klaar(zaak, "oppakken", nu), wekkers.annuleer(zaak, "oppakken"),
      taak.open(zaak, "gesprek", { titel: "Praat met de leerling en de ouders", voor: i.actor.id, handeling: z("gesprek-gevoerd"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 10)) }, nu)]);
  }
  if (soort === "afgesloten") {
    if (i.actor.claims.rol === "systeem" && v.status !== "hersteld") return weiger("De leerling is niet hersteld gemeld.");
    return klaar([wijzig(zaak, { status: "afgesloten", resultaat: d.resultaat, afgesloten: nu }), ...["oppakken", "gesprek"].map((x) => taak.vervalt(zaak, x)), ...["oppakken", "nazorg"].map((x) => wekkers.annuleer(zaak, x))]);
  }
  if (soort === "hersteld") {
    if (v.status === "hersteld") return weiger("Dit stond al vast.");
    return klaar([wijzig(zaak, { status: "hersteld" }), wekkers.zet(zaak, "nazorg", tijd.dagen(nu, REGEL.nazorgDagen))]);
  }
  if (v.status === "gemeld") return weiger("Pak de zaak eerst op.");
  const jaar = leeftijd(v.geboortedatum, nu);
  if (soort === "uitgenodigd") return d.op <= nu ? weiger("Kies een moment in de toekomst.") : klaar([wijzig(zaak, { uitgenodigd: { op: d.op, ...(d.plek ? { plek: d.plek } : {}) } })]);
  if (soort === "gesprek-gevoerd") {
    if (!d.verschenen && !v.uitgenodigd) return weiger("Zonder uitnodiging is niet verschijnen geen feit.");
    if (d.verschenen && !d.afspraken) return weiger("Leg de afspraken vast.");
    return klaar([wijzig(zaak, { gesprekken: [...v.gesprekken, { ...d, op: nu, door: i.actor.id }], uitgenodigd: null, ...(d.verschenen ? { status: "afspraken" } : {}) }), taak.klaar(zaak, "gesprek", nu)]);
  }
  if (soort === "verwezen") {
    if (!d.toestemming) return weiger("Zonder toestemming delen we geen gegevens met hulpverleners. Is het kind onveilig, volg dan de meldcode.");
    return klaar([wijzig(zaak, { verwijzingen: [...v.verwijzingen, { naar: d.naar, op: nu }] })]);
  }
  if (soort === "gewaarschuwd") {
    if (!v.gesprekken.length) return weiger("Praat eerst met de leerling of de ouders.");
    return klaar([wijzig(zaak, { waarschuwing: nu })]);
  }
  if (soort === "maatregel-genomen") {
    if (!v.gesprekken.length) return weiger("Hoor eerst de leerling of de ouder.");
    if (v.soort !== "luxe" && !v.waarschuwing) return weiger("Geef eerst een officiële waarschuwing.");
    if (v.soort !== "luxe" && !v.meldingen.some((m) => m.op > v.waarschuwing)) return weiger("Er is geen nieuw verzuim na de waarschuwing.");
    if (d.soort === "halt" && (d.tegen !== "leerling" || jaar < REGEL.haltVanaf)) return weiger("Halt is voor leerlingen vanaf twaalf jaar.");
    if (d.tegen === "leerling" && jaar < REGEL.pvLeerlingVanaf) return weiger("Een kind onder de twaalf is niet strafbaar. De ouders zijn verantwoordelijk.");
    return klaar([wijzig(zaak, { status: d.soort, maatregel: { ...d, op: nu, door: i.actor.id } })]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function schooldagen(van, tot) {
  let n = 0;
  for (let d = van + "T12:00:00.000Z"; tijd.datum(d) <= tot; d = tijd.dagen(d, 1)) if (tijd.isWerkdag(d)) n++;
  return n;
}
const schooljaar = (datum) => (datum.slice(5) >= "08-01" ? Number(datum.slice(0, 4)) : Number(datum.slice(0, 4)) - 1);

function verlof(i) {
  const e = i.handeling, d = e.data || {}, v = i.stand, nu = i.nu, zaak = e.subject, soort = soortVan(e.type, L + ".");
  if (soort === "aangevraagd") {
    if (v) return weiger("Deze aanvraag bestaat al.");
    const ik = brp.persoon(i.actor.id);
    if (!ik || !(ik.kinderen || []).includes(d.leerling)) return weiger("U kunt alleen voor uw eigen kind verlof vragen.");
    if (d.tot < d.van || d.van < tijd.datum(nu)) return weiger("Kies dagen in de toekomst.");
    if (d.reden === "vakantie") return weiger("Vakantie buiten de schoolvakanties mag alleen door het beroep van een ouder. Kies dan die reden.");
    const n = schooldagen(d.van, d.tot);
    if (!n) return weiger("In die periode zijn geen schooldagen.");
    if (d.reden === "beroep-ouder" && n > REGEL.verlofDirecteur) return weiger("Voor het beroep van een ouder kan hooguit tien schooldagen.");
    // Religieuze verplichting: een kennisgeving, geen besluit (art. 11 onder e en 13).
    const kennis = d.reden === "religieuze-verplichting";
    // Tien dagen gelden per schooljaar, dus eerder toegekend verlof telt mee.
    const eerder = query(L, { op: "=", args: [{ property: "leerling" }, d.leerling] }).filter((x) => x.status === "toegekend" && x.reden === "gewichtige-omstandigheden" && schooljaar(x.van) === schooljaar(d.van)).reduce((t, x) => t + x.schooldagen, 0);
    const beslisser = d.reden === "gewichtige-omstandigheden" && n + eerder > REGEL.verlofDirecteur ? "leerplicht" : "school";
    const tot = tijd.eindeDag(tijd.weken(nu, REGEL.verlofWeken));
    return klaar([
      maak(zaak, L, { ...d, ...oudersVan(d.leerling), ouder1: i.actor.id, ...((x) => (x ? { ouder2: x } : {}))(ouders(d.leerling).find((o) => o !== i.actor.id)), schooldagen: n, beslisser, aangevraagd: nu, ...(kennis ? { status: "kennisgeving", afgesloten: nu } : { status: "aangevraagd", beslisTot: tot }), team: beslisser === "school" ? "school:" + d.school : TEAM }),
      ...(kennis ? [] : [taak.open(zaak, "besluiten", { titel: `Verlofaanvraag: ${n} schooldagen`, team: beslisser === "school" ? "school:" + d.school : TEAM, handeling: L + ".besloten", deadline: tot }, nu)]),
    ]);
  }
  if (!v) return weiger("Deze aanvraag bestaat niet.");
  if (v.status !== "aangevraagd") return weiger(`Deze aanvraag is ${v.status}.`);
  if (soort === "ingetrokken") return klaar([wijzig(zaak, { status: "ingetrokken", afgesloten: nu }), taak.vervalt(zaak, "besluiten")]);
  return klaar([wijzig(zaak, { status: d.toekennen ? "toegekend" : "afgewezen", motivering: d.motivering, afgesloten: nu }), taak.klaar(zaak, "besluiten", nu)]);
}

function reageer(i) {
  const e = i.event, v = i.stand, zaak = e.subject, nu = i.nu, uit = [];
  if (!v) return null;
  // Medewerkers van andere teams kunnen berichten lezen: noem dus geen verzuim of oorzaak.
  const thuis = (sleutel, onderwerp, tekst, ookLeerling) => [...new Set([v.ouder1, v.ouder2, ...(ookLeerling ? [v.leerlingActor] : [])].filter(Boolean))].forEach((p, n) => uit.push(verstuur(zaak, `${sleutel}-${n + 1}`, p, onderwerp, tekst, nu)));
  if (e.type === L + ".besloten") thuis("besluit", v.status === "toegekend" ? "Uw kind krijgt verlof" : "Uw kind krijgt geen verlof", "Lees het besluit in uw dossier. Niet eens? U kunt binnen zes weken bezwaar maken.");
  if (e.type === L + ".aangevraagd") thuis("ontvangen", v.status === "kennisgeving" ? "We weten dat uw kind er niet is" : "We hebben uw aanvraag ontvangen", v.status === "kennisgeving" ? "U hoeft niets meer te doen." : v.beslisser === "school" ? "De directeur van de school beslist." : "Het gaat om meer dan tien schooldagen in dit schooljaar. Daarom beslist de leerplichtambtenaar.");
  const soort = soortVan(e.type, Z + "."), oud = v.geboortedatum && leeftijd(v.geboortedatum, nu) >= 12;
  if (soort === "gemeld" && v.meldingen && v.meldingen.length === 1) thuis("gemeld", "De school heeft ons een bericht gestuurd", "Een leerplichtambtenaar neemt contact met u op om samen te kijken wat er nodig is.", oud);
  if (soort === "uitgenodigd") thuis("gesprek-" + v.uitgenodigd.op, "Kom met ons praten", `Op ${tijd.leesbaar(v.uitgenodigd.op)}. Kunt u niet? Bel ons voor een andere tijd.`, oud);
  if (soort === "gewaarschuwd") thuis("waarschuwing-" + nu, "Lees deze brief van de leerplichtambtenaar", "De brief staat in uw dossier.", oud);
  if (soort === "maatregel-genomen") thuis("maatregel", "Er is een beslissing genomen", "Lees in uw dossier wat er nu gebeurt en wat u kunt doen.", oud);
  return uit.length ? { handelingen: uit } : null;
}

function wekker(i) {
  const v = i.stand, w = i.wekker;
  if (!v) return null;
  if (w.naam === "oppakken" && v.status === "gemeld") return { handelingen: [verstuur(w.zaak, "niet-opgepakt", "team:" + TEAM, "Een melding ligt te lang", "Deze zaak is nog niet opgepakt.", i.nu)] };
  if (w.naam === "nazorg" && v.status === "hersteld") return { handelingen: [{ type: z("afgesloten"), subject: w.zaak, data: { resultaat: "Vier weken geen nieuw verzuim gemeld." } }] };
  return null;
}

function mogelijk(i) {
  const v = i.stand;
  if (!v) return [z("gemeld"), L + ".aangevraagd"];
  if (v.beslisser) return v.status === "aangevraagd" ? [L + ".besloten", L + ".ingetrokken"] : [];
  if (!v.meldingen || v.status === "afgesloten") return [];
  if (v.status === "gemeld") return [z("gemeld"), z("opgepakt"), z("hersteld"), z("afgesloten")];
  return ["gemeld", "uitgenodigd", "gesprek-gevoerd", "verwezen", "gewaarschuwd", "maatregel-genomen", ...(v.status === "hersteld" ? [] : ["hersteld"]), "afgesloten"].map(z);
}

function vraag(i) {
  if (i.vraag !== "kinderen") return { fout: "Onbekende vraag." };
  const ik = brp.persoon(i.actor.id);
  return { kinderen: ((ik && ik.kinderen) || []).map((k) => ({ id: k, p: stand(k) })).filter((x) => x.p && x.p.geboortedatum && leeftijd(x.p.geboortedatum, i.nu) >= REGEL.jongste && leeftijd(x.p.geboortedatum, i.nu) < REGEL.oudste).map((x) => ({ leerling: x.id, naam: x.p.naam })) };
}
