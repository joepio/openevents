// Leerlingenvervoer: vervoer naar school als een kind te ver weg woont of niet zelf kan reizen.
//
// De beslisboom volgt de verordening van Zaanstad 2026 (CVDR755303): kilometergrens (niet bij
// een handicap), de dichtstbijzijnde geschikte school, en dan de goedkoopste vorm die past:
// fiets, openbaar vervoer, eigen vervoer, taxi. Dezelfde functie beantwoordt de vraag vooraf en
// helpt de medewerker; afwijken mag, met een reden.
//
// Bij ouders op twee adressen staat per dagdeel wie het kind brengt en vanaf welk adres. Zo kan
// de vervoerder een ritlijst krijgen en kan elke ouder de eigen kilometers declareren.
// VOORBEELDWAARDEN: kilometervergoeding, drempelbedrag en inkomensgrens draagkracht.

const P = "nl.vng.leerlingenvervoer.", Z = P + "aanvraag", V = P + "vervoer", TEAM = "leerlingenvervoer";
const z = (s) => Z + "." + s, v_ = (s) => V + "." + s;
const REGEL = { grensKm: 6, weken: 8, verdaagWeken: 6, ovMinuten: { bo: 90, vo: 90, sbo: 60, vso: 60, so: 30 }, drempelInkomen: 1770000, drempelBedrag: 65000, draagkrachtKm: 20, draagkrachtInkomen: 4200000, draagkrachtBedrag: 100000, centPerKm: 40, schorsDagen: 28, waarschuwingen: 1, laatVrij: 2, laatBoete: 1000 };
const DICHT = ["toegekend", "afgewezen", "ingetrokken"];

function advies(d) {
  const ziek = !!d.gehandicapt, waarom = [], geen = (r) => ({ recht: false, wijze: "geen", eigenBijdrage: 0, waarom: [r] });
  if (d.dichterbij) return geen("Er is een geschikte school dichterbij.");
  if (!ziek && d.afstandKm <= REGEL.grensKm) return geen(`De school is niet verder dan ${REGEL.grensKm} kilometer.`);
  let wijze;
  if (d.kanFietsen && !ziek) { wijze = "fiets"; waarom.push("Het kind kan fietsen, eventueel met begeleiding."); }
  else {
    const grens = REGEL.ovMinuten[d.schoolsoort], lang = d.reistijdOv != null && d.reistijdOv > grens && (d.reistijdTaxi == null || d.reistijdTaxi <= d.reistijdOv / 2);
    if (!ziek && d.reistijdOv != null && !lang) { wijze = "openbaar-vervoer"; waarom.push(`Met het openbaar vervoer duurt het niet langer dan ${grens} minuten, of een taxi is niet twee keer zo snel.`); }
    else {
      waarom.push(ziek ? "Het kind kan door een handicap niet zelf reizen." : d.reistijdOv == null ? "Er is geen openbaar vervoer." : `Met het openbaar vervoer duurt het langer dan ${grens} minuten.`);
      wijze = d.kanBrengen ? "eigen-vervoer" : "taxi";
      if (d.kanBrengen) waarom.push("Ouders kunnen zelf brengen.");
    }
  }
  const vrij = ziek || d.pleegouder, basis = ["bo", "sbo"].includes(d.schoolsoort), inkomen = d.inkomen || 0;
  let bijdrage = 0;
  if (!vrij && basis && inkomen > REGEL.drempelInkomen) { bijdrage += REGEL.drempelBedrag; waarom.push("U betaalt een drempelbedrag vanwege uw inkomen."); }
  if (!vrij && basis && d.afstandKm > REGEL.draagkrachtKm && inkomen > REGEL.draagkrachtInkomen) { bijdrage += REGEL.draagkrachtBedrag; waarom.push(`U betaalt mee omdat de school verder is dan ${REGEL.draagkrachtKm} kilometer.`); }
  return { recht: true, wijze, begeleiding: ["fiets", "openbaar-vervoer"].includes(wijze) && basis, eigenBijdrage: bijdrage, waarom };
}
const adresVan = (actor) => { const p = actor && brp.persoon(actor); return p && p.adres ? bag.leesbaar(stand(p.adres)) || p.adres : undefined; };
const weekdag = (iso) => new Date(iso).getUTCDay();
// Twee regels voor hetzelfde dagdeel kan niet: een kind is maar op een plek.
const dubbel = (schema) => new Set(schema.map((r) => r.dag + r.deel)).size !== schema.length;

function verwerk(i) { return i.handeling.type.startsWith(V + ".") ? vervoer(i) : aanvraag(i); }

function aanvraag(i) {
  const e = i.handeling, d = e.data || {}, a = i.stand, nu = i.nu, zaak = e.subject, soort = soortVan(e.type, Z + ".");
  if (soort === "ingediend") {
    if (a) return weiger("Deze aanvraag bestaat al.");
    const kind = stand(d.leerling), o = brp.ouders(d.leerling), ik = o.indexOf(i.actor.id);
    if (!kind) return weiger("We vinden dit kind niet in de BRP.");
    if (ik < 0) return weiger("U bent volgens de BRP geen ouder van dit kind.");
    if (dubbel(d.schema)) return weiger("Een dagdeel staat twee keer in het schema.");
    if (d.schema.some((r) => r.ouder === "ouder2") && !o[1]) return weiger("Er is maar één ouder bekend.");
    if (query(Z, `leerling = '${d.leerling}' AND schooljaar = '${d.schooljaar}' AND status IN ('aangevraagd', 'onvolledig', 'toegekend')`).length) return weiger("Voor dit kind en schooljaar is er al een aanvraag.");
    const { leerling, school, schooljaar, schema, rekening, ...g } = d, tot = tijd.eindeDag(tijd.termijn(tijd.weken(nu, REGEL.weken)));
    const samenloop = [["nl.vng.wmo.melding", `inwoner = '${i.actor.id}'`]].filter(([t, f]) => { try { return query(t, f).length; } catch (_) { return false; } }).map(() => "wmo");
    return klaar([
      maak(zaak, Z, { nummer: { $counter: "LV-{jaar}-{n:4}" }, leerling, naam: kind.naam, ouder1: o[0], ...(o[1] ? { ouder2: o[1] } : {}), school, schooljaar, schema, ...(rekening ? { rekening } : {}), gegevens: g, gehandicapt: !!d.gehandicapt, uitkomst: { advies: advies(g) }, ...(samenloop.length ? { samenloop } : {}), aangevraagd: nu, beslisTot: tot, status: "aangevraagd", team: TEAM }),
      taak.open(zaak, "besluiten", { titel: "Leerlingenvervoer beoordelen", team: TEAM, handeling: z("besloten"), deadline: tot }, nu), wekkers.zet(zaak, "termijn", tijd.dagen(tot, -7))]);
  }
  if (!a) return weiger("Deze aanvraag bestaat niet.");
  if (DICHT.includes(a.status)) return weiger("Deze aanvraag is afgesloten.");
  if (soort === "aanvulling-gevraagd") return klaar([wijzig(zaak, { status: "onvolledig", gevraagd: d.wat }), taak.vervalt(zaak, "besluiten"), taak.open(zaak, "aanvullen", { titel: "Vul uw aanvraag aan", toelichting: d.wat, voor: a.ouder1, handeling: z("aangevuld"), deadline: tijd.eindeDag(tijd.weken(nu, 2)) }, nu)]);
  if (soort === "aangevuld") {
    const g = { ...a.gegevens, ...d };
    return klaar([wijzig(zaak, { gegevens: g, gehandicapt: !!g.gehandicapt, uitkomst: { advies: advies(g) }, status: "aangevraagd", gevraagd: null }), taak.klaar(zaak, "aanvullen", nu), taak.open(zaak, "besluiten", { titel: "Leerlingenvervoer beoordelen", team: TEAM, handeling: z("besloten"), deadline: a.beslisTot }, nu)]);
  }
  if (soort === "verdaagd") {
    if (a.verdaagd) return weiger("De termijn is al een keer verlengd.");
    const tot = tijd.eindeDag(tijd.weken(a.beslisTot, REGEL.verdaagWeken));
    return klaar([wijzig(zaak, { verdaagd: true, beslisTot: tot }), wekkers.zet(zaak, "termijn-2", tijd.dagen(tot, -7))]);
  }
  if (soort === "ingetrokken") return klaar([wijzig(zaak, { status: "ingetrokken", afgesloten: nu }), taak.vervalt(zaak, "besluiten"), taak.vervalt(zaak, "aanvullen"), wekkers.annuleer(zaak, "termijn")]);
  if (soort === "besloten") {
    if (a.status === "onvolledig") return weiger("De aanvraag is nog niet compleet.");
    const adv = a.uitkomst.advies;
    if (d.wijze !== adv.wijze && !d.afwijken) return weiger(`Het advies is ${adv.wijze}. Leg uit waarom u afwijkt.`);
    if (d.wijze === "taxi" && !d.vervoerder) return weiger("Kies een vervoerder.");
    const af = [taak.klaar(zaak, "besluiten", nu), wekkers.annuleer(zaak, "termijn"), wekkers.annuleer(zaak, "termijn-2")], u = { advies: adv, wijze: d.wijze, motivering: d.motivering, ...(d.afwijken ? { afwijken: d.afwijken } : {}), op: nu };
    if (d.wijze === "geen") return klaar([...af, wijzig(zaak, { status: "afgewezen", uitkomst: u, afgesloten: nu })]);
    const [j1, j2] = a.schooljaar.split("-"), start = `${j1}-08-01`, van = tijd.datum(nu) > start ? tijd.datum(nu) : start, tot = `${j2}-07-31`;
    const thuis = { ouder1: adresVan(a.ouder1), ouder2: adresVan(a.ouder2) };
    return klaar([...af, wijzig(zaak, { status: "toegekend", uitkomst: u, afgesloten: nu }),
      maak(`${zaak}/vervoer`, V, { zaak, leerling: a.leerling, naam: a.naam, ouder1: a.ouder1, ...(a.ouder2 ? { ouder2: a.ouder2 } : {}), school: a.school, wijze: d.wijze, begeleiding: !!d.begeleiding, afstandKm: a.gegevens.afstandKm, schema: a.schema, adressen: Object.fromEntries(Object.entries(thuis).filter(([, x]) => x)), ...(d.vervoerder ? { vervoerder: d.vervoerder } : {}), van, tot, eigenBijdrage: adv.eigenBijdrage, gedrag: [], teLaat: {}, status: "loopt" }),
      wekkers.zet(zaak, "einde", tijd.eindeDag(tot + "T00:00:00Z"))]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function vervoer(i) {
  const e = i.handeling, d = e.data || {}, v = i.stand, nu = i.nu, id = e.subject, soort = soortVan(e.type, V + ".");
  if (!v) return weiger("Dit vervoer bestaat niet.");
  if (v.status === "gestopt") return weiger("Dit vervoer is gestopt.");
  if (soort === "afgemeld") {
    if (v.wijze !== "taxi") return weiger("Alleen taxiritten hoeft u af te melden.");
    if (d.datum < tijd.datum(nu)) return weiger("Deze dag is al voorbij.");
    if (!v.schema.some((r) => r.dag === weekdag(d.datum) && r.wijze === "taxi" && (d.deel === "beide" || r.deel === d.deel))) return weiger("Op dat moment rijdt er geen taxi voor uw kind.");
    const aid = `${id}/afmelding/${d.datum}-${d.deel}`;
    if (bestaat(aid)) return weiger("Deze rit is al afgemeld.");
    // Op tijd is: de dag ervoor.
    const opTijd = tijd.datum(nu) < d.datum, maand = d.datum.slice(0, 7), laat = (v.teLaat[maand] || 0) + (opTijd ? 0 : 1);
    return klaar([maak(aid, P + "afmelding", { zaak: v.zaak, vervoer: id, vervoerder: v.vervoerder, datum: d.datum, deel: d.deel, opTijd, door: i.actor.id, op: nu }), opTijd ? null : wijzig(id, { teLaat: { ...v.teLaat, [maand]: laat } })]);
  }
  if (soort === "schema-gewijzigd") {
    if (dubbel(d.schema)) return weiger("Een dagdeel staat twee keer in het schema.");
    if (d.vanaf < tijd.datum(tijd.werkdagen(nu, 3))) return weiger("Geef een wijziging minstens drie werkdagen vooraf door.");
    return klaar([wijzig(id, { schema: d.schema })]);
  }
  if (soort === "gedeclareerd") {
    const wie = i.actor.id === v.ouder1 ? "ouder1" : "ouder2", zelf = v.schema.filter((r) => r.wijze === "zelf" && r.ouder === wie).length;
    if (!zelf) return weiger("Volgens het schema brengt u niet zelf.");
    if (d.maand >= nu.slice(0, 7)) return weiger("Declareer na afloop van de maand.");
    const did = `${id}/declaratie/${wie}-${d.maand}`;
    if (bestaat(did)) return weiger("Deze maand heeft u al gedeclareerd.");
    // Een dagdeel is een enkele reis; de ouder rijdt heen en weer terug.
    const dagen = new Set(v.schema.filter((r) => r.wijze === "zelf" && r.ouder === wie).map((r) => r.dag)).size;
    const bedrag = Math.round((zelf / dagen) * d.dagen * 2 * v.afstandKm * REGEL.centPerKm);
    // Een eigen resource: de andere ouder ziet het rekeningnummer en het bedrag niet.
    return klaar([maak(did, P + "declaratie", { zaak: v.zaak, vervoer: id, ouder: i.actor.id, maand: d.maand, dagen: d.dagen, bedrag, rekening: d.rekening, op: nu })]);
  }
  if (soort === "gedrag-gemeld") return klaar([wijzig(id, { gedrag: [...v.gedrag, { wat: d.wat, op: d.op }] }),
    v.gedrag.length >= REGEL.waarschuwingen ? taak.open(v.zaak, "gedrag", { titel: "Weer een incident in de taxi: praat met de ouders", team: TEAM, handeling: v_("geschorst"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 2)) }, nu) : null]);
  if (soort === "geschorst") {
    if (v.gedrag.length <= REGEL.waarschuwingen) return weiger("Geef eerst een waarschuwing.");
    if (d.tot > tijd.datum(tijd.dagen(nu, REGEL.schorsDagen))) return weiger("Schorsen kan voor hoogstens vier weken.");
    return klaar([wijzig(id, { status: "geschorst", geschorstTot: d.tot }), taak.klaar(v.zaak, "gedrag", nu), wekkers.zet(v.zaak, "schorsing-" + d.tot, tijd.eindeDag(d.tot + "T00:00:00Z"))]);
  }
  if (soort === "gestopt") return klaar([wijzig(id, { status: "gestopt", afgesloten: nu }), wekkers.annuleer(v.zaak, "einde")]);
  if (soort === "hervat") return klaar([wijzig(id, { status: "loopt", geschorstTot: null })]);
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const e = i.event, s = i.stand, nu = i.nu;
  if (e.type === "nl.vng.verhuizing.verhuizing.verwerkt") {
    // Verhuisd: het advies kan anders uitvallen. Een medewerker kijkt opnieuw.
    const wie = [...new Set([s && s.aangever, ...((s && s.verhuizerActors) || [])].filter(Boolean))];
    const p = wie.flatMap((w) => query(V, `(ouder1 = '${w}' OR ouder2 = '${w}') AND status = 'loopt'`)).filter((v, n, l) => l.findIndex((x) => x._meta.subject === v._meta.subject) === n);
    return p.length ? { handelingen: p.map((v) => taak.handeling(taak.open(v.zaak, "verhuisd", { titel: "Ouder is verhuisd: klopt het vervoer nog?", team: TEAM, handeling: v_("schema-gewijzigd"), vervoer: v._meta.subject, deadline: tijd.eindeDag(tijd.werkdagen(nu, 5)) }, nu))) } : null;
  }
  if (!s) return null;
  if (e.type.startsWith(Z + ".")) {
    const soort = soortVan(e.type, Z + "."), naar = (k, o, t) => ({ handelingen: ["ouder1", "ouder2"].filter((x) => s[x]).map((x) => verstuur(e.subject, `${k}-${x}`, s[x], o, t, nu)) });
    if (soort === "ingediend") return naar("ontvangen", "We hebben uw aanvraag", `U hoort voor ${tijd.leesbaar(s.beslisTot)} of uw kind vervoer krijgt.`);
    if (soort === "verdaagd") return naar("verdaagd", "We hebben meer tijd nodig", `U hoort nu voor ${tijd.leesbaar(s.beslisTot)} van ons.`);
    if (soort === "besloten") {
      const u = s.uitkomst, r = naar("besluit", u.wijze === "geen" ? "Geen leerlingenvervoer" : "Uw kind krijgt leerlingenvervoer", `${u.motivering}\n\n${u.wijze === "taxi" ? "De vervoerder belt u voor de start. Meld een rit uiterlijk de dag ervoor af als uw kind niet meegaat. " : ""}Bent u het er niet mee eens? Maak binnen zes weken bezwaar.`);
      if (u.wijze !== "geen" && u.advies.eigenBijdrage) r.handelingen.push({ type: "nl.vng.betalingen.betaling.gevraagd", subject: `${e.subject}/betaling/bijdrage`, data: { zaak: e.subject, voor: s.ouder1, bedrag: u.advies.eigenBijdrage, omschrijving: `eigen bijdrage leerlingenvervoer ${s.schooljaar}`, termijnDagen: 30 } });
      return r;
    }
    return null;
  }
  if (!e.type.startsWith(V + ".")) return null;
  const soort = soortVan(e.type, V + ".");
  if (soort === "gedeclareerd") {
    // Deze handeling maakt alleen de declaratie: die is hier het onderwerp.
    const x = s;
    return { handelingen: [{ type: "nl.vng.uitbetalingen.uitbetaling.gevraagd", subject: `${x._meta.subject}/uitbetaling`, data: { zaak: s.zaak, aan: x.ouder, bedrag: x.bedrag, omschrijving: `kilometers school ${x.maand}`, rekening: x.rekening } }] };
  }
  if (soort === "gedrag-gemeld" && s.gedrag.length === 1) return { handelingen: [verstuur(s.zaak, "waarschuwing", s.ouder1, "Waarschuwing over gedrag in de taxi", "De vervoerder meldde een incident. Praat er thuis over. Gebeurt het weer, dan kan het vervoer tijdelijk stoppen.", nu)] };
  if (soort === "geschorst") return { handelingen: [verstuur(s.zaak, "geschorst-" + s.geschorstTot, s.ouder1, "Het vervoer stopt tijdelijk", `Uw kind kan tot en met ${tijd.leesbaar(s.geschorstTot + "T00:00:00Z")} niet mee met de taxi. U zorgt zelf voor vervoer. Uw kind moet wel naar school.`, nu)] };
  if (soort === "afgemeld" && s.teLaat) {
    const maand = Object.keys(s.teLaat).sort().pop(), n = maand && s.teLaat[maand];
    if (n > REGEL.laatVrij && !bestaat(`${s.zaak}/betaling/laat-${maand}-${n}`)) return { handelingen: [{ type: "nl.vng.betalingen.betaling.gevraagd", subject: `${s.zaak}/betaling/laat-${maand}-${n}`, data: { zaak: s.zaak, voor: s.ouder1, bedrag: REGEL.laatBoete, omschrijving: `te laat afgemelde rit (${n} keer in ${maand})`, termijnDagen: 30 } }] };
  }
  return null;
}

function wekker(i) {
  const w = i.wekker, a = i.stand, v = stand(`${w.zaak}/vervoer`);
  if (w.naam === "einde") return v && v.status !== "gestopt" ? { handelingen: [{ type: v_("gestopt"), subject: v._meta.subject, data: { reden: "einde-schooljaar" } }] } : null;
  if (w.naam.startsWith("schorsing-")) return v && v.status === "geschorst" ? { handelingen: [{ type: v_("hervat"), subject: v._meta.subject, data: {} }] } : null;
  if (!a || DICHT.includes(a.status)) return null;
  return { handelingen: [verstuur(w.zaak, w.naam, "team:" + TEAM, "Nog een week voor een aanvraag", `${a.nummer} moet voor ${tijd.leesbaar(a.beslisTot)} af zijn.`, i.nu)] };
}

function mogelijk(i) {
  const s = i.stand;
  if (!s) return [z("ingediend")];
  if (s._meta && s._meta.type === V) return s.status === "gestopt" ? [] : [...(s.wijze === "taxi" ? ["afgemeld", "gedrag-gemeld"] : []), "schema-gewijzigd", ...(s.schema.some((r) => r.wijze === "zelf") ? ["gedeclareerd"] : []), ...(s.gedrag.length > REGEL.waarschuwingen ? ["geschorst"] : []), "gestopt"].map(v_);
  if (!s.leerling || DICHT.includes(s.status)) return [];
  return ["ingetrokken", ...(s.status === "onvolledig" ? ["aangevuld"] : ["besloten", "aanvulling-gevraagd"]), ...(s.verdaagd ? [] : ["verdaagd"])].map(z);
}

function vraag(i) {
  if (i.vraag === "advies") return advies(i.data);
  if (i.vraag !== "ritlijst") return { fout: "Onbekende vraag." };
  const c = i.actor.claims || {}, dag = weekdag(i.data.datum);
  if (c.rol !== "vervoerder" || !c.vervoerder) return { fout: "Alleen een vervoerder krijgt de eigen ritlijst." };
  const af = query(P + "afmelding", `vervoerder = '${c.vervoerder}' AND datum = '${i.data.datum}'`, { pageSize: 1000 });
  const ritten = query(V, `vervoerder = '${c.vervoerder}' AND status = 'loopt'`, { pageSize: 1000 }).filter((v) => v.van <= i.data.datum && v.tot >= i.data.datum)
    .flatMap((v) => v.schema.filter((r) => r.dag === dag && r.wijze === "taxi" && !af.some((x) => x.vervoer === v._meta.subject && ["beide", r.deel].includes(x.deel))).map((r) => ({ naam: v.naam, deel: r.deel, adres: (v.adressen || {})[r.ouder] || "", school: v.school, begeleiding: v.begeleiding })));
  return { datum: i.data.datum, aantal: ritten.length, ritten };
}
