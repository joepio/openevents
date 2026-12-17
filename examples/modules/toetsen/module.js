// Toetsen als gedeelde module. Een andere module vraagt een toets per team
// (toets.gevraagd met zaak, soort, team, eigenaar); het team krijgt een taak en rondt
// alleen de eigen toets af. Wie vroeg, reageert op nl.vng.toetsen.toets.uitgevoerd en
// gebruikt toetsen.allesKlaar-achtige logica met query op de zaak.

const P = "nl.vng.toetsen.toets.";

function verwerk(i) {
  const h = i.handeling, d = h.data || {}, t = i.stand, nu = i.nu, id = h.subject;
  const soort = soortVan(h.type, P);
  if (soort === "gevraagd") {
    if (t && t.status === "open") return weiger("Deze toets staat al open.");
    const deadline = tijd.eindeDag(tijd.werkdagen(nu, d.werkdagen || 10));
    const data = { zaak: d.zaak, soort: d.soort, titel: d.titel, team: d.team, eigenaar: d.eigenaar,
      door: i.actor.id, status: "open", deadline };
    return klaar([
      // Opnieuw vragen: de vorige uitkomst gaat weg (null verwijdert een veld).
      t ? wijzig(id, { ...data, toelichting: null, uitgevoerdDoor: null, uitgevoerdOp: null }) : maak(id, "nl.vng.toetsen.toets", data),
      taak.open(d.zaak, "toets-" + d.soort, { titel: d.titel, team: d.team, handeling: P + "uitgevoerd", toets: id, deadline }, nu),
    ]);
  }
  if (!t) return weiger("Deze toets bestaat niet.");
  if (soort === "uitgevoerd") {
    if (d.uitkomst === "niet-akkoord" && !d.toelichting) return weiger("Licht een niet-akkoord toe.");
    return klaar([
      wijzig(id, { status: d.uitkomst, ...(d.toelichting ? { toelichting: d.toelichting } : {}), uitgevoerdDoor: i.actor.id, uitgevoerdOp: nu }),
      taak.klaar(t.zaak, "toets-" + t.soort, nu),
    ]);
  }
  if (soort === "vervallen")
    return klaar([wijzig(id, { status: "vervallen" }), taak.vervalt(t.zaak, "toets-" + t.soort)]);
  return weiger(`Onbekende handeling ${h.type}.`);
}

function mogelijk(i) {
  const t = i.stand;
  return t && t.status === "open" ? [P + "uitgevoerd"] : [];
}
