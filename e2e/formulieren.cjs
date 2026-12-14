// De invulpagina voor de Formulieren API (VNG API Lab `next`) in een echte browser, met het
// Wmo-formulier uit het profiel:
// - Karel start "Hulp vragen", vult stap 1 in, gaat later verder (concept bewaard);
// - de stap Vervoer verschijnt alleen als hij vervoer aanvinkt (tonenAls);
// - indienen zonder hulpmiddel geeft de fout bij die vraag (if/then in het gegevensschema);
// - de mantelzorger-vragen verschijnen pas bij "Ja", en verborgen antwoorden gaan niet mee;
// - na indienen staat er een taak "persoonlijk plan" klaar, die hij met een formulier afrondt.
// Nodig: OpenEvents met de modules, dev-modus en de demodata
// (examples/modules/basisregistraties/demo.sh), op een lege OpenEvents.
//   NODE_PATH=$(npm root -g) node e2e/formulieren.cjs
const { chromium } = require("playwright");
const OE = process.env.OE || "http://localhost:8080";
const ok = (c, m) => { if (!c) throw new Error(m); console.log("ok  ", m); };
const SHOTS = process.env.SHOTS;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 1000 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  page.on("pageerror", (e) => console.log("pagina-fout:", e.message));
  const shot = (n) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true });
  await page.goto(OE + "/formulieren");
  await page.selectOption("#wie", { label: "Karel (inwoner)" });
  await page.waitForSelector("h2:has-text('Aanvragen en melden')");
  await shot("formulieren-start");
  await page.click(".kaart:has-text('Hulp vragen') button");
  await page.waitForSelector("h2:has-text('Voor wie')");
  ok(await page.locator("input[value=mezelf]:checked").count() === 1, "voor mezelf staat al aan");
  await page.click("button:has-text('Volgende')");
  await page.waitForSelector("h2:has-text('Uw hulpvraag')");
  ok(await page.locator(".stappen li").count() === 5, "stappen zonder Vervoer: Voor wie, Uw hulpvraag, Uw situatie, Contactgegevens, Controleren");
  await page.fill("textarea", "Ik kom niet meer bij de supermarkt sinds mijn heupoperatie.");
  await page.click("label.keuze:has-text('Huishouden') input");
  await page.click("label.keuze:has-text('Vervoer') input");
  ok(await page.locator(".stappen li").count() === 6, "Vervoer aangevinkt: de stap Vervoer verschijnt (tonenAls)");
  await shot("formulieren-stap1");
  await page.click("button:has-text('Later verder')");
  await page.waitForSelector("h2:has-text('Verder invullen')");
  ok(true, "concept bewaard, staat onder Verder invullen");
  await page.click(".kaart:has-text('Hulp vragen') a:has-text('Verder')");
  await page.waitForSelector("h2:has-text('Voor wie')");
  await page.click("button:has-text('Volgende')");
  await page.waitForSelector("textarea");
  ok((await page.inputValue("textarea")).includes("supermarkt"), "antwoorden zijn terug");
  await page.click("button:has-text('Volgende')");
  await page.waitForSelector("h2:has-text('Vervoer')");
  await page.fill("input[type=number]", "300");
  await page.click("button:has-text('Volgende')");
  await page.waitForSelector("h2:has-text('Uw situatie')");
  await page.click("label.keuze:has-text('Alleen') input");
  ok(await page.locator("text=Naam").count() === 0, "mantelzorger-vragen nog verborgen");
  await page.click(".vraag:has-text('Helpt iemand') label:has-text('Ja') input");
  await page.waitForSelector("label:has-text('Naam')");
  await page.fill(".vraag:has-text('Naam') input", "Els");
  await page.click(".vraag:has-text('Helpt iemand') label:has-text('Nee') input");
  ok(await page.locator("label:has-text('Naam')").count() === 0, "bij Nee weer verborgen");
  await page.click("button:has-text('Volgende')");
  await page.waitForSelector("h2:has-text('Contactgegevens')");
  await page.fill(".vraag:has-text('E-mailadres') input", "karel@example.nl");
  await page.click("button:has-text('Volgende')");
  await page.waitForSelector("h2:has-text('Controleer')");
  await page.click("button:has-text('Indienen')");
  await page.waitForSelector(".vraag.fout");
  ok((await page.textContent("h2")) === "Vervoer", "fout: terug naar de stap Vervoer");
  ok(await page.locator(".vraag.fout", { hasText: "hulpmiddel" }).count() === 1, "fout staat bij de vraag over het hulpmiddel");
  await shot("formulieren-fout");
  await page.click("label.keuze:has-text('rollator') input");
  await page.click("button:has-text('Volgende')");
  await page.waitForSelector("h2:has-text('Uw situatie')");
  await page.click("button:has-text('Volgende')");
  await page.waitForSelector("h2:has-text('Contactgegevens')");
  await page.click("button:has-text('Volgende')");
  await page.waitForSelector("h2:has-text('Controleer')");
  await shot("formulieren-controle");
  await page.click("button:has-text('Indienen')");
  await page.waitForSelector(".ok");
  ok(true, "ingediend");
  const tekst = await page.textContent("main");
  ok(tekst.includes("rollator") && !tekst.includes("Els\n") && !tekst.includes("Mantelzorger"), "verborgen mantelzorger is niet meegestuurd");
  await shot("formulieren-ingediend");

  await page.goto(OE + "/formulieren#");
  await page.reload();
  await page.waitForSelector("h2:has-text('Gevraagd door de gemeente')");
  ok(true, "de module vraagt om een persoonlijk plan (taak)");
  await page.click(".kaart.taak a:has-text('Invullen')");
  await page.waitForSelector("textarea");
  await page.fill("textarea", "Mijn buurman kan me naar de winkel rijden.");
  await page.click("button:has-text('Volgende')");
  await page.click("button:has-text('Indienen')");
  await page.waitForSelector(".ok");
  await page.goto(OE + "/formulieren#");
  await page.reload();
  await page.waitForSelector("h2:has-text('Ingediend')");
  ok(await page.locator("h2:has-text('Gevraagd door de gemeente')").count() === 0, "taak is afgerond");
  ok(await page.locator("h2:has-text('Ingediend') ~ .kaart").count() === 2, "twee ingediende formulieren");
  await browser.close();
})().catch((e) => { console.error("FOUT", e.message); process.exit(1); });
