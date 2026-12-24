// Jeugdhulp (Jeugdwet en een gemeentelijke verordening).
//
// Twee ingangen. Een ouder of jeugdige (vanaf twaalf) vraagt hulp: de gemeente onderzoekt
// binnen zes weken, maakt een verslag, en een getekend verslag met hulpvraag telt als
// aanvraag. Of een huisarts, specialist, jeugdarts, gecertificeerde instelling of rechter
// verwijst: dan komt er geen nieuw onderzoek, alleen de vraag of deze gemeente betaalt.
//
// Wie tekent hangt af van de leeftijd: onder twaalf beide ouders, van twaalf tot zestien
// ouders en jeugdige, vanaf zestien de jeugdige alleen. Vanaf zestien kiest de jeugdige ook
// welke ouder meeleest: die ouder verdwijnt dan uit de zaak. Wat een ouder zelf vertelt, is
// een eigen resource die de andere ouder niet kan zien. Een zorgmelding ziet alleen het team.
//
// Termijnen uit de verordening van Ameland (CVDR756341). TE VERIFIEREN: Jeugdwet art. 2.3,
// 2.6 en 7.3.4 en verder. AANNAME: beide ouders in de BRP hebben gezag; het gezagsregister
// is niet gekoppeld.

const P = "nl.vng.jeugdhulp.", Z = P + "hulpvraag", V = P + "voorziening", TEAM = "jeugd";
const z = (s) => Z + "." + s, v_ = (s) => V + "." + s;
const REGEL = { onderzoekWeken: 6, beslisWeken: 10, spoedWeken: 4, familieplanWeken: 2, eigenVraag: 12, zelfBeslissen: 16, perspectief: [17, 4], evaluatieWeken: 6 };
const DICHT = ["toegekend", "afgewezen", "geen-aanvraag", "andere-gemeente", "ingetrokken"];
const TAKEN = ["oppakken", "onderzoeken", "besluiten", "tekenen-ouder1", "tekenen-ouder2", "tekenen-jeugdige"];
const stop = (zaak) => [...TAKEN.map((t) => taak.vervalt(zaak, t)), ...["onderzoek", "besluit"].map((w) => wekkers.annuleer(zaak, w))];
const verjaart = (geb, jaar, maand) => tijd.maanden(geb + "T09:00:00.000Z", jaar * 12 + (maand || 0));

function voorziening(zaak, h, d, nu) {
  const id = `${zaak}/voorziening/1`, kind = stand(h.jeugdige), p = verjaart(h.geboortedatum, ...REGEL.perspectief), tot = tijd.eindeDag(d.tot + "T00:00:00Z");
  const grens = tijd.datum(verjaart(h.geboortedatum, 18)), eind = d.tot > grens ? grens : d.tot, evaluatie = tijd.weken(tijd.eindeDag(eind + "T00:00:00Z"), -REGEL.evaluatieWeken);
  return [
    maak(id, V, { zaak, jeugdige: h.jeugdige, jeugdigeActor: h.jeugdigeActor, naam: kind.naam, geboortedatum: h.geboortedatum, hulp: d.hulp, ...(d.doel ? { doel: d.doel } : {}), vorm: d.vorm || "zorg-in-natura", ...(d.aanbieder ? { aanbieder: d.aanbieder } : {}), ...(d.uren ? { uren: d.uren } : {}), van: d.van, tot: eind, evaluaties: [], status: "toegewezen" }),
    evaluatie > nu ? wekkers.zet(zaak, "evaluatie", evaluatie) : null,
    // Loopt de hulp door tot dicht bij de achttiende verjaardag, dan hoort er een plan te komen.
    p > nu && tot > p ? wekkers.zet(zaak, "perspectief", p) : null,
    wekkers.zet(zaak, "einde", tijd.eindeDag(eind + "T00:00:00Z")),
  ];
}

function verwerk(i) { return i.handeling.type.startsWith(V + ".") ? hulp(i) : hulpvraag(i); }

function hulpvraag(i) {
  const e = i.handeling, d = e.data || {}, h = i.stand, nu = i.nu, zaak = e.subject, ik = i.actor.id, soort = soortVan(e.type, Z + ".");
  if (soort === "gemeld" || soort === "verwezen") {
    if (h) return weiger("Deze hulpvraag bestaat al.");
    const kind = stand(d.jeugdige);
    if (!kind || !kind.geboortedatum) return weiger("We vinden dit kind niet in de BRP.");
    const jaar = tijd.leeftijd(kind.geboortedatum, nu), o = brp.ouders(d.jeugdige);
    if (jaar >= 18) return weiger("Vanaf 18 jaar geldt de Jeugdwet niet meer. Vraag hulp via de Wmo of de huisarts.");
    if (soort === "gemeld") {
      if (kind.actor === ik && jaar < REGEL.eigenVraag) return weiger("Je bent nog geen 12. Vraag een ouder om dit samen te doen.");
      if (kind.actor !== ik && !o.includes(ik)) return weiger("U bent volgens de BRP geen ouder van dit kind.");
    }
    const basis = { nummer: { $counter: "JH-{jaar}-{n:4}" }, jeugdige: d.jeugdige, jeugdigeActor: kind.actor, geboortedatum: kind.geboortedatum, ...(o[0] ? { ouder1: o[0] } : {}), ...(o[1] ? { ouder2: o[1] } : {}), vraag: d.vraag, spoed: !!d.spoed, gemeld: nu, team: TEAM, tekenaars: [], getekend: [] };
    const beslis = tijd.eindeDag(tijd.termijn(tijd.weken(nu, d.spoed ? REGEL.spoedWeken : REGEL.beslisWeken))), onderzoek = tijd.eindeDag(tijd.termijn(tijd.weken(nu, REGEL.onderzoekWeken)));
    if (soort === "verwezen") return klaar([
      maak(zaak, Z, { ...basis, bron: d.soort, onderzoek: { hulp: d.hulp, aanbieder: d.aanbieder }, status: "verwezen", beslisTot: beslis }),
      taak.open(zaak, "besluiten", { titel: "Verwijzing toewijzen", team: TEAM, handeling: z("besloten"), deadline: tijd.eindeDag(tijd.werkdagen(nu, d.spoed ? 1 : 5)), prioriteit: d.spoed ? "hoog" : "normaal" }, nu), wekkers.zet(zaak, "besluit", beslis)]);
    return klaar([
      maak(zaak, Z, { ...basis, bron: "inwoner", familieplan: !!d.familieplan, ...(d.familieplan ? { familieplanVoor: tijd.eindeDag(tijd.weken(nu, REGEL.familieplanWeken)) } : {}), onderzoekVoor: onderzoek, beslisTot: beslis, status: "gemeld" }),
      taak.open(zaak, "oppakken", { titel: d.spoed ? "Spoed: hulpvraag voor een kind" : "Hulpvraag voor een kind", team: TEAM, handeling: z("opgepakt"), deadline: tijd.eindeDag(d.spoed ? nu : tijd.werkdagen(nu, 3)), prioriteit: d.spoed ? "hoog" : "normaal" }, nu),
      wekkers.zet(zaak, "onderzoek", tijd.dagen(onderzoek, -7)), wekkers.zet(zaak, "besluit", beslis)]);
  }
  if (!h) return weiger("Deze hulpvraag bestaat niet.");
  const jaar = tijd.leeftijd(h.geboortedatum, nu);
  if (soort === "inzage-gewijzigd") {
    if (jaar < REGEL.zelfBeslissen) return weiger("Vanaf 16 jaar kun je hier zelf over beslissen.");
    const o = brp.ouders(h.jeugdige), nr = o.indexOf(d.ouder);
    if (nr < 0) return weiger("Dit is geen ouder volgens de BRP.");
    const veld = "ouder" + (nr + 1), dicht = (h.geenInzage || []).filter((x) => x !== d.ouder);
    return klaar([wijzig(zaak, { [veld]: d.toegestaan ? d.ouder : null, geenInzage: d.toegestaan ? dicht : [...dicht, d.ouder] }), d.toegestaan ? null : taak.vervalt(zaak, "tekenen-" + veld)]);
  }
  if (soort === "zorg-gemeld") return klaar([maak(`${zaak}/veiligheid/${nu}`, P + "veiligheidsmelding", { zaak, zorg: d.zorg, naar: d.naar, door: ik, op: nu })]);
  if (DICHT.includes(h.status)) return weiger("Deze hulpvraag is afgesloten.");
  if (soort === "verhaal-gedaan") return klaar([maak(`${zaak}/verhaal/${nu}`, P + "verhaal", { zaak, van: ik, tekst: d.tekst, op: nu })]);
  if (soort === "ingetrokken") {
    if (jaar >= REGEL.zelfBeslissen && ik !== h.jeugdigeActor) return weiger("De jeugdige is 16 of ouder en beslist dit zelf.");
    return klaar([...stop(zaak), wijzig(zaak, { status: "ingetrokken", afgesloten: nu })]);
  }
  if (soort === "opgepakt") {
    if (!["gemeld", "verwezen"].includes(h.status)) return weiger("Deze hulpvraag is al opgepakt.");
    if (!d.woonplaatsbeginsel) {
      if (!d.toelichting) return weiger("Schrijf op welke gemeente wel verantwoordelijk is.");
      return klaar([...stop(zaak), wijzig(zaak, { status: "andere-gemeente", besluit: { motivering: d.toelichting }, afgesloten: nu })]);
    }
    return klaar([wijzig(zaak, { behandelaar: ik, ...(h.status === "gemeld" ? { status: "onderzoek" } : {}) }), taak.klaar(zaak, "oppakken", nu),
      h.status === "gemeld" ? taak.open(zaak, "onderzoeken", { titel: "Gesprek voeren en verslag maken", voor: ik, handeling: z("onderzocht"), deadline: h.onderzoekVoor }, nu) : null]);
  }
  if (soort === "onderzocht") {
    if (!["onderzoek", "ondertekenen"].includes(h.status)) return weiger("Pak de hulpvraag eerst op.");
    if (h.familieplan && nu < h.familieplanVoor && h.status === "onderzoek") return weiger(`Het gezin maakt tot ${tijd.leesbaar(h.familieplanVoor)} een eigen plan.`);
    if (!d.kindGesproken && !d.geenGesprek) return weiger("Praat ook met het kind, of leg uit waarom dat niet kon.");
    const nodig = [...(jaar < REGEL.zelfBeslissen ? ["ouder1", "ouder2"].filter((o) => h[o]) : []), ...(jaar >= REGEL.eigenVraag ? ["jeugdige"] : [])];
    const wie = (x) => (x === "jeugdige" ? h.jeugdigeActor : h[x]);
    return klaar([
      wijzig(zaak, { onderzoek: { problemen: d.problemen, eigenKracht: d.eigenKracht, nodig: d.nodig, kindGesproken: d.kindGesproken, ...(d.geenGesprek ? { geenGesprek: d.geenGesprek } : {}), op: nu }, status: "ondertekenen", tekenaars: nodig.map(wie), getekend: [] }),
      taak.klaar(zaak, "onderzoeken", nu), wekkers.annuleer(zaak, "onderzoek"),
      ...nodig.map((x) => taak.open(zaak, "tekenen-" + x, { titel: "Lees en teken het verslag", voor: wie(x), handeling: z("ondertekend"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 10)) }, nu))]);
  }
  if (soort === "ondertekend") {
    if (h.status !== "ondertekenen") return weiger("Er ligt geen verslag om te tekenen.");
    if (!h.tekenaars.includes(ik)) return weiger("U hoeft dit verslag niet te tekenen.");
    if (h.getekend.includes(ik)) return weiger("U heeft al getekend.");
    const naam = ik === h.jeugdigeActor ? "jeugdige" : ik === h.ouder1 ? "ouder1" : "ouder2", klaarTaak = taak.klaar(zaak, "tekenen-" + naam, nu);
    if (!d.hulpAanvragen) return klaar([...stop(zaak).filter((c) => c && c.resourceId !== klaarTaak.resourceId), klaarTaak, wijzig(zaak, { status: "geen-aanvraag", getekend: [...h.getekend, ik], afgesloten: nu })]);
    const getekend = [...h.getekend, ik], af = h.tekenaars.every((x) => getekend.includes(x));
    return klaar([wijzig(zaak, { getekend, ...(af ? { status: "aangevraagd" } : {}), ...(d.opmerking ? { onderzoek: { ...h.onderzoek, opmerkingen: [...(h.onderzoek.opmerkingen || []), { van: naam, tekst: d.opmerking }] } } : {}) }), klaarTaak,
      af ? taak.open(zaak, "besluiten", { titel: "Besluiten over jeugdhulp", team: TEAM, handeling: z("besloten"), deadline: h.beslisTot }, nu) : null]);
  }
  if (soort === "besloten") {
    if (!["aangevraagd", "verwezen"].includes(h.status) && !(h.spoed && h.status === "onderzoek")) return weiger("Er is nog geen aanvraag: het verslag moet eerst getekend zijn.");
    if (!d.toekennen && h.status === "verwezen") return weiger("Een verwijzing van een arts of rechter wijst de gemeente niet inhoudelijk af. Is een andere gemeente verantwoordelijk, leg dat dan vast bij oppakken.");
    const b = { toegekend: d.toekennen, motivering: d.motivering, op: nu, opTijd: nu <= h.beslisTot };
    if (!d.toekennen) return klaar([...stop(zaak).filter((c) => c && !c.resourceId.endsWith("/besluiten")), taak.klaar(zaak, "besluiten", nu), wijzig(zaak, { status: "afgewezen", besluit: b, afgesloten: nu })]);
    const hulpSoort = d.hulp || (h.onderzoek || {}).hulp, aanbieder = d.aanbieder || (h.onderzoek || {}).aanbieder;
    if (!hulpSoort || !d.van || !d.tot) return weiger("Noem de hulp en de periode.");
    if (d.tot < d.van) return weiger("Het eind ligt voor het begin.");
    if (d.vorm === "pgb" && !d.pgbPlan) return weiger("Beoordeel eerst het plan voor het persoonsgebonden budget.");
    if (d.vorm !== "pgb" && !aanbieder) return weiger("Kies een aanbieder.");
    return klaar([...stop(zaak).filter((c) => c && !c.resourceId.endsWith("/besluiten")), taak.klaar(zaak, "besluiten", nu),
      wijzig(zaak, { status: "toegekend", besluit: { ...b, hulp: hulpSoort, vorm: d.vorm || "zorg-in-natura", van: d.van, tot: d.tot, ...(d.pgbPlan ? { pgbPlan: d.pgbPlan } : {}) }, afgesloten: nu }),
      ...voorziening(zaak, h, { ...d, hulp: hulpSoort, ...(d.vorm === "pgb" ? {} : { aanbieder }) }, nu)]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function hulp(i) {
  const e = i.handeling, d = e.data || {}, v = i.stand, nu = i.nu, soort = soortVan(e.type, V + ".");
  if (!v) return weiger("Deze hulp bestaat niet.");
  if (v.status === "beeindigd") return weiger("Deze hulp is al gestopt.");
  if (soort === "gestart") return v.status === "loopt" ? weiger("Deze hulp loopt al.") : klaar([wijzig(e.subject, { status: "loopt", gestart: d.op })]);
  if (soort === "geevalueerd") return klaar([wijzig(e.subject, { evaluaties: [...v.evaluaties, { doelBehaald: d.doelBehaald, toelichting: d.toelichting, op: nu }] }), taak.klaar(v.zaak, "evalueren", nu)]);
  if (soort === "perspectief-vastgelegd") return klaar([wijzig(e.subject, { perspectief: { plan: d.plan, op: nu } }), taak.klaar(v.zaak, "perspectief", nu)]);
  if (soort === "beeindigd") return klaar([wijzig(e.subject, { status: "beeindigd", reden: d.reden, afgesloten: nu }), ...["evaluatie", "perspectief", "einde"].map((w) => wekkers.annuleer(v.zaak, w)), ...["evalueren", "perspectief"].map((t) => taak.vervalt(v.zaak, t))]);
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const s = i.stand, nu = i.nu, sub = i.event.subject;
  if (!s || !s.geboortedatum || !i.event.type.startsWith(Z + ".")) return null;
  const soort = soortVan(i.event.type, Z + "."), jaar = tijd.leeftijd(s.geboortedatum, nu);
  const allen = [...["ouder1", "ouder2"].filter((o) => s[o]), ...(jaar >= REGEL.eigenVraag ? ["jeugdigeActor"] : [])];
  const naar = (sleutel, onderwerp, tekst) => ({ handelingen: allen.map((w) => verstuur(sub, `${sleutel}-${w}`, s[w], onderwerp, tekst, nu)) });
  if (soort === "gemeld") return naar("ontvangen", "We hebben uw hulpvraag", `${s.spoed ? "We bellen vandaag." : "We bellen u binnen een week voor een gesprek."} U mag iemand meenemen, ook een onafhankelijke cliëntondersteuner. Die is gratis.${s.familieplan ? ` U kunt tot ${tijd.leesbaar(s.familieplanVoor)} zelf een plan maken met familie en vrienden.` : ""}`);
  if (soort === "opgepakt" && s.status === "andere-gemeente") return naar("besluit", "Een andere gemeente gaat hierover", s.besluit.motivering);
  if (soort === "onderzocht") return naar("verslag", "Het verslag staat klaar", "Lees het verslag. Klopt er iets niet? Schrijf dat erbij als u tekent.");
  if (soort === "besloten") return naar("besluit", "Ons besluit over jeugdhulp", s.status === "toegekend" ? "Er komt hulp. In het besluit staat welke hulp, van wie en tot wanneer." : "Er komt geen hulp van de gemeente. In het besluit staat waarom. Bent u het er niet mee eens? Maak binnen zes weken bezwaar.");
  return null;
}

function wekker(i) {
  const h = i.stand, w = i.wekker, nu = i.nu;
  if (!h) return null;
  const v = stand(`${w.zaak}/voorziening/1`);
  if (["onderzoek", "besluit"].includes(w.naam)) return DICHT.includes(h.status) ? null : { handelingen: [verstuur(w.zaak, w.naam, h.behandelaar || "team:" + TEAM, w.naam === "besluit" ? "De beslistermijn is voorbij" : "Nog een week voor het onderzoek", `${h.nummer}: ${w.naam === "besluit" ? "beslis vandaag en bel het gezin." : `het verslag moet voor ${tijd.leesbaar(h.onderzoekVoor)} klaar zijn.`}`, nu)] };
  if (!v || v.status === "beeindigd") return null;
  if (w.naam === "einde") return { handelingen: [{ type: v_("beeindigd"), subject: v._meta.subject, data: { reden: tijd.leeftijd(h.geboortedatum, nu) >= 18 ? "achttien" : "termijn-voorbij" } }] };
  const evalueren = w.naam === "evaluatie";
  return { handelingen: [taak.handeling(taak.open(w.zaak, evalueren ? "evalueren" : "perspectief", { titel: evalueren ? "Evalueren: is er nog hulp nodig?" : "Plan maken voor na de achttiende verjaardag", team: TEAM, handeling: v_(evalueren ? "geevalueerd" : "perspectief-vastgelegd"), deadline: tijd.eindeDag(tijd.weken(nu, 4)) }, nu))] };
}

function mogelijk(i) {
  const s = i.stand;
  if (!s) return [z("gemeld"), z("verwezen")];
  if (s._meta && s._meta.type === V) return s.status === "beeindigd" ? [] : [...(s.status === "toegewezen" ? [v_("gestart")] : []), v_("geevalueerd"), v_("perspectief-vastgelegd"), v_("beeindigd")];
  if (!s.jeugdige) return [];
  const altijd = [z("inzage-gewijzigd"), z("zorg-gemeld")];
  if (DICHT.includes(s.status)) return altijd;
  return [...altijd, z("verhaal-gedaan"), z("ingetrokken"), ...({ gemeld: ["opgepakt"], verwezen: ["opgepakt", "besloten"], onderzoek: ["onderzocht", ...(s.spoed ? ["besloten"] : [])], ondertekenen: ["ondertekend", "onderzocht"], aangevraagd: ["besloten"] }[s.status] || []).map(z)];
}
