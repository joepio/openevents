// AVG-verzoeken: inzage, correctie, verwijdering, beperking, bezwaar en overdracht.
//
// Een verzoek via DigiD is meteen van de juiste persoon; komt het via het KCC, dan stelt de
// gemeente eerst de identiteit vast. De privacymedewerker zet een deelvraag uit bij elke
// afdeling. Een afdeling ziet alleen het eigen deel, de inwoner ziet pas het antwoord als
// gegevens van anderen eruit zijn. Binnen een maand volgt een besluit; twee maanden erbij kan
// alleen als dat binnen de eerste maand wordt gemeld. Een correctie, wissing of beperking gaat
// ook naar de organisaties die de gegevens eerder kregen (AVG art. 19).
//
// Bronnen: AVG art. 12 en 15 tot en met 22; EDPB-richtsnoeren 01/2022; UAVG art. 34 en 41.

const P = "nl.vng.avgverzoek.", Z = P + "verzoek", D = P + "deel", TEAM = "privacy";
const z = (s) => Z + "." + s, d_ = (s) => D + "." + s;
const REGEL = { maanden: 1, verlengMaanden: 2, deelWerkdagen: 10 };
const DICHT = ["afgehandeld", "ingetrokken"], WIJZIGT = ["correctie", "verwijdering", "beperking"];
const delen = (id) => query(D, `zaak = '${id}'`, { pageSize: 100 });
const uitzetten = (id, nu) => taak.open(id, "uitzetten", { titel: "AVG-verzoek uitzetten bij afdelingen", team: TEAM, handeling: z("uitgezet"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 3)) }, nu);

function verwerk(i) { return i.handeling.type.startsWith(D + ".") ? deel(i) : verzoek(i); }

function deel(i) {
  const e = i.handeling, d = e.data || {}, x = i.stand, nu = i.nu, id = e.subject;
  if (!x) return weiger("Deze vraag bestaat niet.");
  if (x.status === "opgeleverd") return weiger("Uw afdeling heeft al geantwoord.");
  if (d.gevonden && (!d.systemen || !d.systemen.length)) return weiger("In welke systemen staan de gegevens?");
  if (d.gevonden && x.recht === "inzage" && !d.gegevens) return weiger("Beschrijf welke gegevens, waarvoor en van wie.");
  if (d.gevonden && WIJZIGT.includes(x.recht) && !d.uitgevoerd && !d.bewaarplicht) return weiger("Wat is er aangepast, of welke bewaarplicht houdt dat tegen?");
  const rest = delen(x.zaak).filter((y) => y._meta.subject !== id && y.status === "open"), v = stand(x.zaak);
  return klaar([wijzig(id, { ...d, status: "opgeleverd", door: i.actor.id, afgesloten: nu }), taak.klaar(x.zaak, "deel-" + x.voorTeam, nu),
    ...(rest.length ? [] : [wijzig(x.zaak, { status: "besluit" }), taak.open(x.zaak, "besluiten", { titel: "Antwoord samenstellen en besluiten", team: TEAM, handeling: z("besloten"), deadline: v.beslisTot }, nu)])]);
}

function verzoek(i) {
  const e = i.handeling, d = e.data || {}, v = i.stand, nu = i.nu, id = e.subject, rol = i.actor.claims.rol, soort = soortVan(e.type, Z + ".");
  if (soort === "ingediend") {
    if (v) return weiger("Dit verzoek bestaat al.");
    if (rol === "kcc" && !d.namens) return weiger("Van wie is dit verzoek?");
    if (rol === "inwoner" && d.namens) return weiger("U doet dit verzoek voor uzelf.");
    const zeker = rol === "inwoner", tot = tijd.eindeDag(tijd.termijn(tijd.maanden(nu, REGEL.maanden)));
    return klaar([
      maak(id, Z, { nummer: { $counter: "AVG-{jaar}-{n:4}" }, inwoner: d.namens || i.actor.id, recht: d.recht, omschrijving: d.omschrijving, ...(d.onderwerpen ? { onderwerpen: d.onderwerpen } : {}), identiteit: zeker, ontvangen: nu, beslisTot: tot, verlengd: false, status: zeker ? "ontvangen" : "identiteit-nodig", team: TEAM }),
      zeker ? uitzetten(id, nu) : taak.open(id, "identiteit", { titel: "Stel vast wie dit verzoek doet", team: TEAM, handeling: z("identiteit-vastgesteld"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 5)) }, nu),
      wekkers.zet(id, "termijn", tijd.dagen(tot, -10))]);
  }
  if (!v) return weiger("Dit verzoek bestaat niet.");
  if (soort === "ontvangers-ingelicht") return klaar([wijzig(id, { besluit: { ...v.besluit, ingelicht: d.wie } }), taak.klaar(id, "inlichten", nu)]);
  if (DICHT.includes(v.status)) return weiger("Dit verzoek is afgehandeld.");
  if (soort === "ingetrokken") return klaar([wijzig(id, { status: "ingetrokken", afgesloten: nu }), ...["uitzetten", "identiteit", "besluiten", ...delen(id).map((x) => "deel-" + x.voorTeam)].map((t) => taak.vervalt(id, t)), wekkers.annuleer(id, "termijn")]);
  if (soort === "identiteit-vastgesteld") return v.identiteit ? weiger("De identiteit is al bekend.") : klaar([wijzig(id, { identiteit: true, status: "ontvangen" }), taak.klaar(id, "identiteit", nu), uitzetten(id, nu)]);
  if (soort === "verlengd") {
    if (v.verlengd) return weiger("De termijn is al een keer verlengd.");
    if (nu > tijd.eindeDag(tijd.maanden(v.ontvangen, REGEL.maanden))) return weiger("Verlengen moet binnen een maand na ontvangst (AVG art. 12 lid 3).");
    const tot = tijd.eindeDag(tijd.termijn(tijd.maanden(v.ontvangen, REGEL.maanden + REGEL.verlengMaanden)));
    return klaar([wijzig(id, { verlengd: true, beslisTot: tot, besluit: { verlenging: d.motivering } }), wekkers.verzet(id, "termijn", tijd.dagen(tot, -10))]);
  }
  if (!v.identiteit) return weiger("Stel eerst vast wie dit verzoek doet.");
  if (soort === "uitgezet") {
    const al = delen(id).map((x) => x.voorTeam), nieuw = [...new Set(d.teams)].filter((t) => !al.includes(t)), voor = tijd.eindeDag(tijd.werkdagen(nu, REGEL.deelWerkdagen));
    if (!nieuw.length) return weiger("Deze afdelingen kregen de vraag al.");
    return klaar([wijzig(id, { status: "verzamelen", behandelaar: i.actor.id }), taak.klaar(id, "uitzetten", nu), taak.vervalt(id, "besluiten"),
      ...nieuw.flatMap((t) => [maak(`${id}/deel/${t}`, D, { zaak: id, inwoner: v.inwoner, recht: v.recht, vraag: d.vraag, voorTeam: t, deadline: voor, status: "open" }), taak.open(id, "deel-" + t, { titel: `AVG-verzoek (${v.recht}): zoek de gegevens`, team: t, handeling: d_("opgeleverd"), deel: `${id}/deel/${t}`, deadline: voor }, nu)])]);
  }
  if (soort === "besloten") {
    const alle = delen(id);
    if (d.grond !== "buitensporig" && (!alle.length || alle.some((x) => x.status === "open"))) return weiger("Nog niet alle afdelingen hebben geantwoord.");
    if (d.uitkomst !== "ingewilligd" && !d.grond) return weiger("Kies de grond om te weigeren.");
    if (v.recht === "inzage" && d.uitkomst !== "afgewezen" && !d.antwoord) return weiger("Voeg het overzicht voor de inwoner toe.");
    if (d.uitkomst !== "afgewezen" && alle.some((x) => x.overAnderen) && !d.anderenAfgeschermd) return weiger("Er staan gegevens van anderen in. Haal die eerst weg.");
    if (d.uitkomst === "ingewilligd" && v.recht === "verwijdering" && alle.some((x) => x.bewaarplicht)) return weiger("Een afdeling heeft een bewaarplicht. Kies deels ingewilligd en leg uit waarom.");
    const ontvangers = [...new Set(alle.flatMap((x) => x.ontvangers || []))];
    return klaar([wijzig(id, { status: "afgehandeld", besluit: { ...(v.besluit || {}), uitkomst: d.uitkomst, ...(d.grond ? { grond: d.grond } : {}), motivering: d.motivering, op: nu, opTijd: nu <= v.beslisTot }, ...(d.antwoord ? { antwoord: d.antwoord } : {}), afgesloten: nu }), taak.klaar(id, "besluiten", nu), taak.vervalt(id, "uitzetten"), wekkers.annuleer(id, "termijn"),
      WIJZIGT.includes(v.recht) && d.uitkomst !== "afgewezen" && ontvangers.length ? taak.open(id, "inlichten", { titel: `Licht in: ${ontvangers.join(", ")}`, team: TEAM, handeling: z("ontvangers-ingelicht"), deadline: tijd.eindeDag(tijd.werkdagen(nu, 5)) }, nu) : null]);
  }
  return weiger(`Onbekende handeling ${e.type}.`);
}

function reageer(i) {
  const v = i.stand, nu = i.nu, id = i.event.subject, soort = soortVan(i.event.type, Z + ".");
  if (!v || !i.event.type.startsWith(Z + ".")) return null;
  const naar = (k, o, t) => ({ handelingen: [verstuur(id, k, v.inwoner, o, t, nu)] });
  if (soort === "ingediend") return naar("ontvangen", "We hebben uw privacyverzoek", `U hoort voor ${tijd.leesbaar(v.beslisTot)} van ons.${v.identiteit ? "" : " We moeten eerst zeker weten dat u het bent. We nemen contact op."}`);
  if (soort === "verlengd") return naar("verlengd", "We hebben meer tijd nodig", `${v.besluit.verlenging} U hoort nu voor ${tijd.leesbaar(v.beslisTot)} van ons. U kunt een klacht indienen bij de Autoriteit Persoonsgegevens.`);
  if (soort === "besloten") return naar("besluit", { ingewilligd: "We doen wat u vraagt", deels: "We doen een deel van wat u vraagt", afgewezen: "We kunnen niet doen wat u vraagt" }[v.besluit.uitkomst], `${v.besluit.motivering}${v.antwoord ? " Het overzicht staat in uw zaak." : ""} Niet eens? Maak binnen zes weken bezwaar, of dien een klacht in bij de Autoriteit Persoonsgegevens.`);
  return null;
}

function wekker(i) {
  const v = i.stand;
  if (!v || DICHT.includes(v.status)) return null;
  const mist = delen(i.wekker.zaak).filter((x) => x.status === "open").map((x) => x.voorTeam);
  return { handelingen: [verstuur(i.wekker.zaak, "termijn-" + tijd.datum(v.beslisTot), v.behandelaar || "team:" + TEAM, "Nog tien dagen voor een AVG-verzoek", `${v.nummer} moet voor ${tijd.leesbaar(v.beslisTot)} af zijn.${mist.length ? ` We wachten op: ${mist.join(", ")}.` : ""}`, i.nu)] };
}

function mogelijk(i) {
  const s = i.stand;
  if (!s) return [z("ingediend")];
  if (s._meta && s._meta.type === D) return s.status === "open" ? [d_("opgeleverd")] : [];
  if (!s.recht) return [];
  if (DICHT.includes(s.status)) return bestaat(taak.id(s._meta.subject, "inlichten")) ? [z("ontvangers-ingelicht")] : [];
  return ["ingetrokken", ...(s.verlengd ? [] : ["verlengd"]), ...(s.identiteit ? ["uitgezet", "besloten"] : ["identiteit-vastgesteld"])].map(z);
}
