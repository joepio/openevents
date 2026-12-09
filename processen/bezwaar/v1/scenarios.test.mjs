import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { openVerplichting, verwerkBewijs, beoordeel } from "./ontvangst.mjs";

const lees = (pad) => readFileSync(new URL(pad, import.meta.url), "utf8");
const pakket = JSON.parse(lees("regels.json"));
const scenarios = JSON.parse(lees("scenarios.json"));
const moduleMap = "../../../examples/modules/bezwaar/";
const manifest = JSON.parse(lees(moduleMap + "module.json"));
const code = lees(moduleMap + "module.js");
const ontvangen = "2030-04-01T10:00:00Z";
const type = "nl.vng.bezwaar.bezwaar.ingediend";
const actor = { id: "urn:voorbeeld:inwoner", claims: { rol: "inwoner" } };

for (const s of scenarios) {
  test(s.id + " [" + s.regel + "] " + s.als + " " + s.dan, () => {
    const regel = pakket.regels.find((r) => r.id === s.regel);
    assert.ok(regel, "onbekende regel in scenario");
    assert.equal(manifest.id, pakket.module.id);
    assert.equal(manifest.version, pakket.module.versie);
    assert.ok(manifest.verwerkt.includes(type) && manifest.reageert.includes(type));
    assert.ok(ontvangen.slice(0, 10) >= pakket.geldigVanaf);

    // Echte domeinlogica, met de JSON-invoer van de modulehost. Geen HTTP-host.
    const { verwerk, reageer } = runInNewContext(code + "\n;({verwerk, reageer})", {});
    const zaak = "urn:voorbeeld:bezwaar:" + s.id;
    const handeling = { type, subject: zaak, data: {
      besluit: "urn:voorbeeld:besluit", datumBesluit: "2030-03-30", gronden: s.gronden,
    }};
    const { commits } = verwerk({ handeling, actor, stand: null, nu: ontvangen });
    const stand = commits.find((c) => c.resourceId === zaak).resourceData;
    assert.equal(stand.status, s.zaakstatus);
    assert.equal(Date.parse(stand.ontvangen), Date.parse(ontvangen));
    const event = { type, subject: zaak, id: "indiening-" + s.id, data: { commits } };
    const acties = reageer({ event, stand, nu: ontvangen }).handelingen;
    const berichten = acties.flatMap((actie) => actie.data.commits)
      .filter((c) => c.resourceData?.soort === "ontvangstbevestiging");
    assert.equal(berichten.length, 1, "één ontvangstbevestiging per bezwaar");
    const bericht = berichten[0];
    assert.equal(bericht.resourceData.aan, actor.id);
    assert.equal(bericht.resourceData.zaak, zaak);
    assert.ok(bericht.resourceData.tekst.trim());

    let taak = openVerplichting(pakket, regel, stand.ontvangen, bericht.resourceId);
    assert.equal(taak.regel, s.regel);
    assert.equal(taak.versie, pakket.versie);
    assert.equal(taak.bewijs, null, "een intern bericht is geen verzendbewijs");
    for (const stap of s.stappen) {
      // De verzenddienst is een fixture. Tests kiezen het tijdstip, zonder sleep.
      if (stap.uitkomst) {
        const resultaat = { uitkomst: stap.uitkomst, berichtId: bericht.resourceId, op: stap.op,
          bewijsId: stap.uitkomst === "aanvaard" ? "testbewijs-" + s.id : null };
        assert.equal(verwerkBewijs(taak, { ...resultaat, berichtId: "ander" }), taak);
        taak = verwerkBewijs(taak, resultaat);
      }
      const verwacht = { status: stap.verwacht };
      if ("opTijd" in stap) verwacht.opTijd = stap.opTijd;
      assert.deepEqual(beoordeel(taak, stap.op), verwacht, stap.op);
      if (stap.verwacht !== "verzonden") assert.equal(taak.bewijs, null);
    }
  });
}
