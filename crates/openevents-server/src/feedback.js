// De feedbackknop en het melden van fouten, voor alle schermen (docs/beheer.md).
// Alles gaat naar OpenEvents zelf (POST /feedback en /fouten), nooit rechtstreeks naar Sentry.
// Wat meegaat is de naam van het scherm uit een vaste lijst, browser, systeem en een plek in
// onze eigen code. Nooit het adres van de pagina, de tekst van een fout, of iets van een zaak.
(() => {
  let opties, referentie;
  const wacht = [], gemeld = new Set();

  function omgeving() {
    const ua = navigator.userAgent;
    const eerste = (lijst) => (lijst.find(([, patroon]) => patroon.test(ua)) || ["anders"])[0];
    return {
      scherm: opties.scherm(),
      browser: eerste([["Edge", /Edg(e|A|iOS)?\//], ["Firefox", /Firefox|FxiOS/], ["Chrome", /Chrome|CriOS/], ["Safari", /Safari/]]),
      systeem: eerste([["iOS", /iPhone|iPad/], ["Android", /Android/], ["Windows", /Windows/], ["macOS", /Mac OS X/], ["Linux", /Linux/]]),
    };
  }
  const stuur = (pad, body) => fetch(pad, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + opties.token() }, body: JSON.stringify(body) });

  // Chrome: "at functie (url:regel:kolom)"; Firefox en Safari: "functie@url:regel:kolom".
  function stapel(tekst) {
    return String(tekst || "").split("\n").flatMap((r) => {
      const m = r.match(/^\s*at (?:(?:async )?(.*?) \()?(\w+:\/\/.*?):(\d+):(\d+)\)?$/) || r.match(/^(.*?)@(\w+:\/\/.*?):(\d+):(\d+)$/);
      if (!m) return [];
      let url;
      try { url = new URL(m[2]); } catch { return []; }
      return url.origin === location.origin ? [{ functie: m[1] || "?", bestand: url.pathname.replace(/(.)\/$/, "$1"), regel: +m[3], kolom: +m[4] }] : [];
    }).slice(0, 30);
  }

  /** Meldt een fout in onze eigen code. Een antwoord van de API of een netwerkstoring is dat niet. */
  async function meldFout(e) {
    if (!["TypeError", "ReferenceError", "RangeError", "SyntaxError"].includes(e?.name) || /fetch|NetworkError|Load failed/i.test(e.message)) return;
    if (!opties) return void (wacht.length < 5 && wacht.push(e));
    const s = stapel(e.stack), plek = s[0] && `${e.name} ${s[0].bestand}:${s[0].regel}:${s[0].kolom}`;
    if (!opties.config || !opties.token() || !plek || gemeld.has(plek) || gemeld.size > 20) return;
    gemeld.add(plek);
    try {
      const r = await stuur("/fouten", { soort: e.name, context: omgeving(), stapel: s });
      if (r.ok) referentie = (await r.json()).foutreferentie || referentie;
    } catch { /* de fout zelf staat al in de console */ }
  }
  addEventListener("error", (e) => meldFout(e.error));
  addEventListener("unhandledrejection", (e) => meldFout(e.reason));

  function open() {
    if (document.querySelector("dialog.oe-feedback")) return;
    const o = omgeving(), ref = referentie, d = document.createElement("dialog");
    d.className = "oe-feedback";
    d.setAttribute("aria-labelledby", "oe-fb-kop");
    d.innerHTML = `<form><h2 id="oe-fb-kop">Feedback over OpenEvents</h2>
      <label for="oe-fb-tekst">Wat gaat er mis of wat kan beter?</label>
      <textarea id="oe-fb-tekst" required maxlength="2000" rows="5" aria-describedby="oe-fb-hint"></textarea>
      <p id="oe-fb-hint">Noem geen namen, BSN of andere gegevens uit een zaak.</p>
      <label for="oe-fb-email">E-mailadres voor een reactie (mag leeg)</label>
      <input id="oe-fb-email" type="email" maxlength="200" autocomplete="email">
      <p>Dit gaat mee: <span class="mee"></span></p>
      <p role="alert"></p>
      <div><button>Versturen</button> <button type="button">Annuleren</button></div></form>`;
    d.querySelector(".mee").textContent = [`scherm ${o.scherm}`, `versie ${opties.config.versie}`, `${o.browser} op ${o.systeem}`, ref && `foutreferentie ${ref.slice(0, 8)}`].filter(Boolean).join(", ") + ".";
    // Eigen formulier: de luisteraars van de pagina gaan hier niet over.
    for (const s of ["submit", "click", "input", "change", "keydown"]) d.addEventListener(s, (e) => e.stopPropagation());
    const f = d.querySelector("form"), [versturen, annuleren] = d.querySelectorAll("button"), melding = d.querySelector("[role=alert]");
    annuleren.onclick = () => d.close();
    d.onclose = () => d.remove();
    f.onsubmit = async (e) => {
      e.preventDefault();
      versturen.disabled = true; melding.textContent = "";
      try {
        const r = await stuur("/feedback", { tekst: f.querySelector("textarea").value, email: f.querySelector("input").value, context: o, ...(ref ? { foutreferentie: ref } : {}) });
        if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail || "Versturen lukte niet.");
        if (ref === referentie) referentie = undefined;
        f.innerHTML = `<h2 id="oe-fb-kop">Verstuurd</h2><p role="status">Bedankt voor uw feedback.</p><div><button type="button">Sluiten</button></div>`;
        f.querySelector("button").onclick = () => d.close();
        f.querySelector("button").focus();
      } catch (err) {
        melding.textContent = err instanceof TypeError ? "Geen verbinding. Probeer het opnieuw." : err.message;
        versturen.disabled = false;
      }
    };
    document.body.append(d);
    d.showModal();
    f.querySelector("textarea").focus();
  }

  /** Een pagina roept dit aan zodra /ui/config er is: {config, token(), scherm()}. */
  window.oeFeedback = Object.assign((o) => {
    opties = o;
    if (!o.config) return void (wacht.length = 0);
    const stijl = document.createElement("style");
    stijl.textContent = `.oe-fb-knop { font: inherit; font-size: 14px; color: inherit; background: none; border: 1px solid currentColor; border-radius: 4px; padding: 4px 10px; cursor: pointer; }
      dialog.oe-feedback { width: min(480px, calc(100vw - 32px)); border: 1px solid var(--line, #ccc); border-radius: 6px; padding: 20px; background: var(--bg, #fff); color: var(--ink, #1b1b1b); }
      dialog.oe-feedback::backdrop { background: rgb(0 0 0 / .45); }
      .oe-feedback h2 { margin: 0 0 12px; font-size: 20px; } .oe-feedback p { margin: 4px 0 12px; font-size: 14px; } .oe-feedback label { display: block; font-weight: 600; margin: 0 0 4px; }
      .oe-feedback textarea, .oe-feedback input { display: block; width: 100%; box-sizing: border-box; font: inherit; color: inherit; background: var(--bg, #fff); border: 1px solid var(--line, #999); border-radius: 4px; padding: 8px; }
      .oe-feedback [role=alert]:empty { display: none; } .oe-feedback [role=alert] { font-weight: 600; }
      .oe-feedback button { font: inherit; border-radius: 4px; padding: 8px 14px; cursor: pointer; border: 1px solid currentColor; background: none; color: inherit; } .oe-feedback button:first-child { background: #154273; border-color: #154273; color: #fff; } .oe-feedback button:disabled { opacity: .5; }`;
    document.head.append(stijl);
    const knop = document.createElement("button");
    knop.type = "button"; knop.className = "oe-fb-knop"; knop.textContent = "Feedback"; knop.onclick = open;
    // Zonder login kan niemand iets sturen; de knop komt zodra er iemand is.
    const toon = () => { knop.hidden = !o.token(); };
    toon(); setInterval(toon, 1000);
    (document.querySelector("header .bar") || document.querySelector("header")).append(knop);
    for (const e of wacht.splice(0)) meldFout(e);
  }, { meldFout });
})();
