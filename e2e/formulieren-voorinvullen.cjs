// Realistische formulieren in een echte browser: voorinvullen uit BRP, BAG en RDW, en
// adressen opzoeken op postcode en huisnummer.
// - Jan geeft een verhuizing door: zijn huidige adres staat vast (BRP), het nieuwe adres
//   zoekt hij op (Havenweg 12 heeft drie toevoegingen), zijn partner en kind staan klaar
//   om mee te verhuizen; een onbekende postcode geeft een melding.
// - Jan vraagt een parkeervergunning aan: adres vast, kenteken uit de RDW, contactgegevens
//   van de vorige inzending.
// - Karel meldt een hulpvraag voor zijn moeder, die buiten de gemeente woont: het adres
//   staat niet in de BAG, dus hij vult straat en woonplaats zelf in.
// Nodig: OpenEvents met de modules, dev-modus, OPENEVENTS_ADMINS=urn:admin en
// examples/modules/basisregistraties/demo.sh.
//   NODE_PATH=$(npm root -g) node e2e/formulieren-voorinvullen.cjs
const { chromium } = require("playwright");
const OE = process.env.OE || "http://localhost:8080";
const ok = (c, m) => { if (!c) throw new Error(m); console.log("ok  ", m); };
const SHOTS = process.env.SHOTS;
const over = (dagen) => new Date(Date.now() + dagen * 864e5).toISOString().slice(0, 10);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 1100 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  page.on("pageerror", (e) => console.log("pagina-fout:", e.message));
  const shot = (n) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true });
  const als = async (wie) => { await page.goto(OE + "/formulieren"); await page.selectOption("#wie", { label: wie }); await page.waitForSelector("h2:has-text('Aanvragen en melden')"); };
  const start = async (titel) => { await page.click(`.kaart:has-text('${titel}') button`); await page.waitForSelector("form#stap"); };
  const volgende = async (kop) => { await page.click("button:has-text('Volgende')"); await page.waitForSelector(`h2:has-text('${kop}')`); };
  const adres = async (vraag, postcode, nr) => {
    const v = page.locator(`.vraag:has-text('${vraag}')`);
    await v.locator("input.postcode").fill(postcode);
    await v.locator("input.nr").fill(String(nr));
    await v.locator("input.nr").blur();
    await page.waitForFunction((t) => [...document.querySelectorAll(".vraag")].find((x) => x.textContent.includes(t))?.querySelector(".gevonden, .melding, [data-kies]"), vraag);
  };

  // ---------- verhuizing ----------
  await als("Jan Jansen (inwoner, Kerkstraat 1)");
  await start("Verhuizing doorgeven");
  const nu = page.locator(".vraag:has-text('Uw adres nu')");
  ok((await nu.textContent()).includes("Kerkstraat 1, 1234 AB Demodam"), "huidig adres uit de BRP");
  ok(await nu.locator("input").count() === 0 && (await nu.textContent()).includes("Basisregistratie Personen"), "huidig adres staat vast, met de bron");
  await adres("Uw nieuwe adres", "9999zz", 1);
  ok(await page.locator(".vraag:has-text('Uw nieuwe adres') .melding", { hasText: "niet in de Basisregistratie Adressen" }).count() === 1, "onbekend adres: melding");
  ok(await page.locator(".vraag:has-text('Uw nieuwe adres') input").count() === 2, "en geen vrije invoer, want het nieuwe adres moet in de BAG staan");
  await adres("Uw nieuwe adres", "1236 ef", 12);
  ok(await page.locator("[data-kies]").count() === 3, "Havenweg 12 heeft drie toevoegingen om uit te kiezen");
  await page.click("label.keuze:has-text('Havenweg 12-2') input");
  await page.waitForSelector(".gevonden");
  ok((await page.textContent(".gevonden")).includes("Havenweg 12-2, 1236 EF Demodam"), "gekozen adres staat er volledig");
  ok(await page.inputValue(".vraag:has-text('Uw nieuwe adres') input.postcode") === "1236EF", "postcode genormaliseerd");
  await page.fill("input[type=date]", over(10));
  await page.click("label.keuze:has-text('Bij iemand in') input");
  await page.waitForSelector(".vraag:has-text('hoofdbewoner') input");
  await page.fill(".vraag:has-text('hoofdbewoner') input", "Piet de Boer");
  await shot("verhuizing-adres");
  await volgende("Wie verhuizen er mee?");
  ok(await page.locator("input[data-vinkje]:checked").count() === 2, "partner en kind uit de BRP, aangevinkt");
  ok(await page.locator("button:has-text('Toevoegen'), button:has-text('Verwijderen')").count() === 0, "vaste lijst: niemand toevoegen of weghalen");
  await page.click(".herhaal:has-text('Tim Jansen') input[data-vinkje]");
  await shot("verhuizing-mee");
  await volgende("Contactgegevens");
  ok(await page.inputValue(".vraag:has-text('E-mailadres') input") === "", "nog geen contactgegevens bekend");
  await page.fill(".vraag:has-text('E-mailadres') input", "jan@example.nl");
  await volgende("Controleer");
  const controle = await page.textContent("dl.overzicht");
  ok(controle.includes("Havenweg 12-2, 1236 EF Demodam") && controle.includes("Mira Jansen, Verhuist mee: ja") && controle.includes("Tim Jansen, Verhuist mee: nee"), "controle toont adres en wie meegaat");
  await shot("verhuizing-controle");
  await page.click("button:has-text('Indienen')");
  await page.waitForSelector(".ok");
  ok(true, "verhuizing ingediend");

  // ---------- parkeervergunning ----------
  await page.goto(OE + "/formulieren#"); await page.reload(); await page.waitForSelector("h2:has-text('Aanvragen en melden')");
  await start("Parkeervergunning");
  ok((await page.textContent(".vraag:has-text('Uw adres')")).includes("Kerkstraat 1"), "adres uit de BRP");
  ok(await page.inputValue(".vraag:has-text('Kenteken') input") === "AB-123-C", "kenteken uit de RDW");
  ok((await page.textContent(".vraag:has-text('Kenteken')")).includes("Pas het aan"), "kenteken mag hij aanpassen");
  await volgende("Contactgegevens");
  ok(await page.inputValue(".vraag:has-text('E-mailadres') input") === "jan@example.nl", "e-mailadres van de vorige inzending");
  ok((await page.textContent(".vraag:has-text('E-mailadres')")).includes("eerder ingevuld"), "met de bron erbij");
  await shot("parkeren-contact");
  await volgende("Controleer");
  await page.click("button:has-text('Indienen')");
  await page.waitForSelector(".ok");
  ok(true, "parkeervergunning aangevraagd");

  // ---------- Wmo voor iemand anders ----------
  await als("Karel (inwoner)");
  await start("Hulp vragen");
  ok((await page.textContent(".vraag:has-text('Naam')")).includes("Karel de Vries"), "naam uit de BRP");
  ok((await page.textContent("form")).includes("Molenweg 10B, 1235 CD Demodam"), "adres uit de BRP");
  await page.click("label.keuze:has-text('Voor iemand anders') input");
  await page.waitForSelector(".vraag:has-text('Wat is uw relatie') select");
  await page.fill(".vraag:has-text('Naam'):not(:has(.vast)) input", "Anna de Vries");
  await page.fill("input[type=date]", "1931-03-02");
  await page.selectOption(".vraag:has-text('Wat is uw relatie') select", "ouder");
  await adres("Woont deze persoon buiten", "3511 ab", 1);
  ok(await page.locator(".melding", { hasText: "Vul de rest zelf in" }).count() === 1, "adres buiten de gemeente: niet gevonden, zelf invullen mag");
  await page.fill("input[data-k=straat]", "Domplein");
  await page.fill("input[data-k=woonplaats]", "Utrecht");
  await shot("wmo-voor-wie");
  await volgende("Uw hulpvraag");
  await page.fill("textarea", "Mijn moeder kan niet meer zelf koken en schoonmaken.");
  await page.click("label.keuze:has-text('Huishouden') input");
  await volgende("Uw situatie");
  await page.click("label.keuze:has-text('Alleen') input");
  await volgende("Contactgegevens");
  await page.fill(".vraag:has-text('E-mailadres') input", "karel@example.nl");
  await volgende("Controleer");
  ok((await page.textContent("dl.overzicht")).includes("Domplein 1, 3511 AB Utrecht"), "controle toont het zelf ingevulde adres");
  await page.click("button:has-text('Indienen')");
  await page.waitForSelector(".ok");
  ok(true, "Wmo-melding voor zijn moeder ingediend");
  await browser.close();
})().catch((e) => { console.error("FOUT", e.message); process.exit(1); });
