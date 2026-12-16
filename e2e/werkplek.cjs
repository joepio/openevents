// De werkplek in een echte browser, over drie modules heen, zonder code per domein:
// - Ahmed (buitenruimte) ziet de melding van Priya in zijn werkvoorraad en handelt af;
// - Kim (KCC) start via "Nieuw" een melding namens een beller, met het formulier uit het profiel;
// - Lisa (Woo) beoordeelt documenten met een lijst-formulier (regels toevoegen) en ziet de
//   weigering van de module als de grond ontbreekt.
// Nodig: OpenEvents met de modules, dev-modus en OPENEVENTS_ADMINS=urn:admin op OE, en de
// beheerders en gebieden uit ontola/melden seed.sh.
//   NODE_PATH=$(npm root -g) node e2e/werkplek.cjs
const { chromium } = require("playwright");
const OE = process.env.OE || "http://localhost:8080";
const ok = (c, m) => { if (!c) throw new Error(m); console.log("ok  ", m); };
const handeling = (token, type, subject, data) => fetch(OE + "/events", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token },
  body: JSON.stringify({ specversion: "1.0", id: crypto.randomUUID(), source: "urn:test", type, subject, data }) }).then((r) => r.status);

(async () => {
  const melding = "urn:uuid:" + crypto.randomUUID(), woo = "urn:uuid:" + crypto.randomUUID();
  ok(await handeling("dev:https://id.example.nl/priya|rol=inwoner", "nl.vng.openbareruimte.melding.gedaan", melding, { categorie: "losse-tegel", lon: 5.1201, lat: 52.1001, omschrijving: "Tegel los voor de bakker" }) === 201, "Priya meldt (API)");
  ok(await handeling("dev:https://id.example.nl/journalist|rol=journalist", "nl.vng.woo.verzoek.ingediend", woo, { onderwerp: "Alle stukken over het nieuwe zwembad" }) === 201, "journalist dient Woo-verzoek in (API)");

  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on("pageerror", (e) => console.log("pagina-fout:", e.message));
  const als = async (naam) => { await page.goto(OE + "/werkplek"); await page.selectOption("#wie", { label: naam }); await page.waitForSelector("h1:has-text('Zaken')"); await page.waitForSelector("#lijst table, #lijst p"); };

  await als("Ahmed (buitenruimte noord)");
  ok(await page.locator("#lijst tr", { hasText: "losse tegel" }).count() === 1, "Ahmed ziet de taak in zijn werkvoorraad");
  await page.click("#lijst tr:has-text('losse tegel')");
  await page.waitForSelector("#status");
  const knoppen = await page.locator("details.handeling > summary, .handeling.taak > form > button").allTextContents();
  ok(["Inplannen", "Afhandelen"].every((k) => knoppen.some((x) => x.startsWith(k))), "handelingen uit profiel en module: " + knoppen.join(", "));
  ok(await page.locator(".kaart.taak .handeling.taak button", { hasText: "Afhandelen" }).count() === 1, "de handeling van de open taak staat open");
  const af = page.locator(".handeling.taak form");
  await af.locator('select[name="resultaat"]').selectOption("opgelost");
  await af.locator('[name="toelichting"]').fill("Tegel teruggelegd");
  await af.locator("button.knop").click();
  await page.waitForFunction(() => document.querySelector("#status")?.textContent === "afgehandeld");
  ok(true, "afgehandeld via het generieke formulier");
  await page.waitForSelector("#tijdlijn strong:has-text('Uw melding is afgehandeld')");
  ok(true, "het bericht van de module staat bij de zaak");

  await als("Kim (KCC)");
  await page.click("#nav-nieuw");
  await page.click("ul.starten a:has-text('Melding doen')");
  const start = page.locator("form", { has: page.locator('select[name="categorie"]') });
  await start.locator('select[name="categorie"]').selectOption("straatverlichting");
  await start.locator('[name="lon"]').fill("5.1");
  await start.locator('[name="lat"]').fill("52.12");
  await start.locator('[name="namens"]').fill("https://id.example.nl/sanne");
  await start.locator("button.knop").click();
  await page.waitForSelector("#status");
  ok((await page.textContent("main")).includes("buitenruimte-noord"), "KCC startte een melding; team volgt uit het gebied");

  await als("Lisa (Woo-coordinator)");
  ok(await page.locator("#lijst tr", { hasText: "zwembad" }).count() + await page.locator("#lijst tr").count() > 0, "Lisa heeft werk");
  await page.goto(OE + "/werkplek#zaak/" + encodeURIComponent(woo));
  await page.waitForSelector(".handeling");
  const beoordeel = page.locator(".handeling", { hasText: "documenten" }).first();
  if (await beoordeel.locator("summary").count()) await beoordeel.locator("summary").click();
  const rij = (n) => beoordeel.locator(".rij").nth(n);
  await rij(0).locator('[name="id"]').fill("d1");
  await rij(0).locator('[name="titel"]').fill("Raadsvoorstel");
  await rij(0).locator('select[name="oordeel"]').selectOption("openbaar");
  await beoordeel.locator("[data-erbij]").click();
  await rij(1).locator('[name="id"]').fill("d2");
  await rij(1).locator('[name="titel"]').fill("Offerte bouwbedrijf");
  await rij(1).locator('select[name="oordeel"]').selectOption("deels-openbaar");
  await beoordeel.locator("form > button.knop").click();
  await page.waitForFunction(() => [...document.querySelectorAll("form > .err")].some((e) => e.textContent.includes("Offerte bouwbedrijf")));
  ok(true, "de module weigert: grond ontbreekt bij de offerte");
  await rij(1).locator('[name="grond"]').fill("5.1 lid 1 onder c");
  await beoordeel.locator("form > button.knop").click();
  await page.waitForFunction(() => document.querySelector("main").textContent.includes("5.1 lid 1 onder c"));
  ok((await page.textContent("main")).includes("5.1 lid 1 onder c"), "beoordeling opgeslagen, met grond");
  await page.screenshot({ path: process.env.SHOT || "/tmp/werkplek.png", fullPage: true });

  // Werkvoorraad zoals in andere tools: oppakken, filteren, bulk, notities, live.
  const meldingen = [];
  for (let i = 0; i < 3; i++) {
    const s = "urn:uuid:" + crypto.randomUUID();
    meldingen.push(s);
    await handeling("dev:https://id.example.nl/priya|rol=inwoner", "nl.vng.openbareruimte.melding.gedaan", s, { categorie: "graffiti", lon: 5.05 + i * 0.01, lat: 52.12, omschrijving: "Graffiti op de muur " + i });
  }
  await als("Ahmed (buitenruimte noord)");
  await page.click("[data-bak=team]");
  await page.fill("#f-zoek", "graffiti");
  await page.waitForFunction(() => document.querySelectorAll("tr[data-zaak]").length === 3);
  ok(true, "zoeken: drie graffiti-taken");
  await page.locator("tr[data-zaak]").first().locator("[data-doe=opgepakt]").click();
  await page.waitForFunction(() => [...document.querySelectorAll("tr[data-zaak]")].some((r) => r.textContent.includes("ik")));
  await page.click("[data-bak=mijn]");
  await page.waitForFunction(() => document.querySelectorAll("tr[data-zaak]").length === 1);
  ok(true, "oppakken: de zaak staat bij Mijn werk");
  await page.selectOption("#f-weergave", "+");
  await page.fill("#f-naam", "Mijn graffiti");
  await page.click("#f-bewaar");
  await page.waitForSelector("#f-weergave option:has-text('Mijn graffiti')", { state: "attached" });
  ok(true, "weergave bewaard");

  await page.click("[data-bak=team]");
  await page.waitForFunction(() => document.querySelectorAll("tr[data-zaak]").length === 3);
  await page.check("#alles");
  await page.waitForSelector("#b-h");
  const opties = await page.locator("#b-h option").allTextContents();
  ok(opties.some((o) => o.startsWith("Inplannen")) && opties.some((o) => o.startsWith("Prioriteit")), "bulk: wat op alle drie kan: " + opties.join(", "));
  await page.selectOption("#b-h", { label: opties.find((o) => o.startsWith("Prioriteit")) });
  await page.selectOption("#b-form select[name=prioriteit]", "hoog");
  await page.click("#b-form button.knop");
  await page.waitForFunction(() => document.querySelectorAll("#b-uit li").length === 3);
  ok((await page.locator("#b-uit li.err").count()) === 0, "bulk: prioriteit hoog op drie taken");

  await page.goto(OE + "/werkplek#zaak/" + encodeURIComponent(meldingen[1]));
  await page.waitForSelector("#notitie");
  await page.fill("#notitie-tekst", "Eigenaar van het pand gebeld");
  await page.click("#notitie button");
  await page.waitForSelector(".notitie");
  ok((await page.textContent(".notitie")).includes("Eigenaar van het pand gebeld"), "notitie geplaatst");
  const st = await fetch(OE + "/subjects/" + encodeURIComponent(meldingen[1]) + "/related", { headers: { authorization: "Bearer dev:https://id.example.nl/priya|rol=inwoner" } }).then((r) => r.json());
  ok(!(st.results || []).some((r) => r._meta.type === "openevents.notitie"), "de melder ziet de notitie niet");

  // Live: iemand anders handelt af terwijl Ahmed kijkt.
  await handeling("dev:https://id.example.nl/joost|rol=medewerker|team=buitenruimte-noord", "nl.vng.openbareruimte.melding.afgehandeld", meldingen[1], { resultaat: "opgelost" });
  await page.waitForFunction(() => document.querySelector("#status")?.textContent === "afgehandeld", null, { timeout: 10000 });
  ok(true, "live: de zaak ververst zelf na de handeling van een collega");
  await page.screenshot({ path: (process.env.SHOT || "/tmp/werkplek.png").replace(".png", "-zaak.png"), fullPage: true });
  await page.goto(OE + "/werkplek#");
  await page.click("[data-bak=team]");
  await page.fill("#f-zoek", "");
  await page.waitForSelector("tr[data-zaak]");
  await page.screenshot({ path: (process.env.SHOT || "/tmp/werkplek.png").replace(".png", "-voorraad.png"), fullPage: true });
  await browser.close();
  console.log("klaar");
})().catch((e) => { console.error("FOUT", e.message); process.exit(1); });
