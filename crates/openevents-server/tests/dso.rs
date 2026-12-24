//! Ketentest van de DSO-koppeling (docs/dso.md): het fictieve DSO-LV
//! (`openevents-dso-proef`) en OpenEvents praten over echt HTTP met elkaar. Het
//! Omgevingsloket dient in, vult aan en trekt in; ketenpartners beantwoorden
//! actieverzoeken; publicaties gaan naar DROP; een storing valt uit en wordt opnieuw
//! verwerkt.

use std::sync::{Arc, OnceLock};

use openevents_core::kv::MemoryStore;
use openevents_core::{Actor, Register};
use openevents_dso_proef::{hash, router as dso_router, SAMENWERKEN, SLEUTEL};
use openevents_modules::ModuleHost;
use openevents_server::auth::{AuthConfig, Tickets};
use openevents_server::dso::{oordeel, synchroniseer, Dso};
use openevents_server::{modules, router, AppState};
use serde_json::{json, Value};

const TRIGGER: &str = "fictieve-triggersleutel";
const FEMKE: &str = "dev:https://id.example.nl/femke|rol=medewerker|team=vergunningen";
const FLEUR: &str = "dev:https://id.example.nl/fleur|rol=medewerker|team=functioneel-beheer";
const EIGENAAR: &str = "https://id.example.nl/wolvenhoek-eigenaar";

fn root(p: &str) -> String {
    format!("{}/../../{p}", env!("CARGO_MANIFEST_DIR"))
}

struct Keten {
    state: AppState,
    oe: String,
    dso: String,
    http: reqwest::Client,
}

async fn keten() -> Keten {
    static DIR: OnceLock<tempfile::TempDir> = OnceLock::new();
    let dir = DIR.get_or_init(|| tempfile::tempdir().unwrap());
    std::env::set_var("OPENEVENTS_BIJLAGEN", dir.path());

    let oe_listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let oe = format!("http://{}", oe_listener.local_addr().unwrap());
    let dso_listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let dso = format!("http://{}", dso_listener.local_addr().unwrap());
    let afleveren = Some((format!("{oe}/dso/verzoeknotificatie"), TRIGGER.to_string()));
    tokio::spawn(async move {
        axum::serve(dso_listener, dso_router(SLEUTEL, afleveren))
            .await
            .unwrap()
    });

    let wasm = std::fs::read(root("modules/js-runner.wasm"))
        .expect("build modules/js-runner first: modules/js-runner/build.sh");
    let mut host = ModuleHost::new(&wasm).unwrap();
    host.load_dir(std::path::Path::new(&root("examples/modules")))
        .unwrap();
    let koppeling: Value = serde_json::from_str(
        &std::fs::read_to_string(root("crates/openevents-server/src/dso-koppeling.json")).unwrap(),
    )
    .unwrap();
    let state = AppState {
        register: Arc::new(Register::open(Arc::new(MemoryStore::new())).unwrap()),
        auth: AuthConfig {
            dev_auth: true,
            admins: vec!["urn:admin".into()],
            ..Default::default()
        },
        tickets: Arc::new(Tickets::default()),
        schemas: Arc::new(openevents_server::schemas::Schemas::new(None)),
        notificaties: vec![],
        klantinteracties: None,
        brp: None,
        dso: Some(Arc::new(
            Dso::new(&dso, SLEUTEL, TRIGGER, koppeling).unwrap(),
        )),
        modules: Some(Arc::new(host)),
    };
    modules::install(&state).await;
    tokio::spawn(modules::run_reactions(state.clone()));
    let app = router(state.clone());
    tokio::spawn(async move { axum::serve(oe_listener, app).await.unwrap() });

    // De BAG-stand-in met het rijksmonument, en de legesverordening.
    let admin = Actor {
        id: "urn:admin".into(),
        claims: json!({}),
        admin: true,
    };
    let trust = vec![state
        .register
        .profile_of_type("nl.vng.basisregistraties.adres")
        .unwrap()];
    state.register.submit_with(&admin, json!({
        "specversion": "1.0", "id": "bag-1", "source": "urn:test", "type": "json.commit.transaction", "subject": "urn:test:bag",
        "data": { "commits": [ { "resourceId": "urn:bag:wolvenhoek-1", "type": "nl.vng.basisregistraties.adres", "resourceData": {
            "straat": "Wolvenhoek", "huisnummer": "1", "postcode": "5211HH", "woonplaats": "'s-Hertogenbosch",
            "gebruiksdoel": "woonfunctie", "bouwjaar": 1650, "monument": "rijksmonument" } } ] } }), &trust).await.unwrap();
    let k = Keten {
        state,
        oe,
        dso,
        http: reqwest::Client::new(),
    };
    let (s, v) = k.event(FLEUR, "nl.vng.omgevingsvergunning.legesverordening.vastgesteld", "urn:leges:2027",
        json!({ "titel": "Legesverordening 2027", "geldigVanaf": "2020-01-01", "regels": [ { "activiteit": "bouwen", "percentage": 3.2, "minimum": 25000 } ] })).await;
    assert!(s < 300, "{v}");
    k
}

impl Keten {
    async fn oe(
        &self,
        method: reqwest::Method,
        pad: &str,
        wie: &str,
        body: Option<Value>,
    ) -> (u16, Value) {
        let mut r = self
            .http
            .request(method, format!("{}{pad}", self.oe))
            .header("authorization", format!("Bearer {wie}"));
        if let Some(b) = body {
            r = r.json(&b);
        }
        let r = r.send().await.unwrap();
        (r.status().as_u16(), r.json().await.unwrap_or(Value::Null))
    }
    async fn event(&self, wie: &str, soort: &str, subject: &str, data: Value) -> (u16, Value) {
        let e = json!({ "specversion": "1.0", "id": uuid::Uuid::now_v7().to_string(), "source": "urn:test",
            "type": soort, "subject": subject, "data": data });
        let r = self
            .oe(reqwest::Method::POST, "/events", wie, Some(e))
            .await;
        self.stil().await;
        r
    }
    async fn stand(&self, subject: &str, wie: &str) -> Value {
        let (s, v) = self
            .oe(
                reqwest::Method::GET,
                &format!("/subjects/{}", urlencode(subject)),
                wie,
                None,
            )
            .await;
        assert_eq!(s, 200, "{subject}: {v}");
        v
    }
    async fn query(&self, wie: &str, q: Value) -> Vec<Value> {
        let (s, v) = self.oe(reqwest::Method::POST, "/query", wie, Some(q)).await;
        assert_eq!(s, 200, "{v}");
        v["results"].as_array().unwrap().clone()
    }
    /// Het Omgevingsloket (de proef) dient in, vult aan of trekt in.
    async fn loket(&self, body: Value) -> Value {
        let r = self
            .http
            .post(format!("{}/proef/verzoeken", self.dso))
            .json(&body)
            .send()
            .await
            .unwrap();
        assert_eq!(r.status().as_u16(), 201);
        let v: Value = r.json().await.unwrap();
        self.stil().await;
        v
    }
    async fn proef(&self, pad: &str, body: Value) -> Value {
        let r = self
            .http
            .post(format!("{}{pad}", self.dso))
            .json(&body)
            .send()
            .await
            .unwrap();
        assert!(r.status().is_success(), "{pad}: {}", r.status());
        r.json().await.unwrap_or(Value::Null)
    }
    async fn proef_get(&self, pad: &str) -> Value {
        self.http
            .get(format!("{}{pad}", self.dso))
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap()
    }
    async fn dso_get(&self, pad: &str) -> Value {
        self.http
            .get(format!("{}{pad}", self.dso))
            .header("x-api-key", SLEUTEL)
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap()
    }
    async fn sync(&self) -> Value {
        let v = synchroniseer(&self.state).await;
        self.stil().await;
        v
    }
    /// Tot de reacties van de modules klaar zijn.
    async fn stil(&self) {
        let mut last = self.state.register.head().unwrap();
        loop {
            tokio::time::sleep(std::time::Duration::from_millis(400)).await;
            let now = self.state.register.head().unwrap();
            if now == last {
                return;
            }
            last = now;
        }
    }
}
fn urlencode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn wolvenhoek(nr: &str) -> Value {
    json!({
        "soort": "indienen", "verzoeknummer": nr, "typeVerzoek": "aanvraag vergunning",
        "projectomschrijving": "Pand splitsen in twee woningen en een dakkapel aan de voorzijde",
        "aanvrager": { "identificatie": EIGENAAR, "soort": "natuurlijk persoon" },
        "locatie": { "adres": { "straat": "Wolvenhoek", "huisnummer": 1, "postcode": "5211 HH", "woonplaats": "'s-Hertogenbosch" } },
        "activiteiten": [ { "naam": "Bouwactiviteit (omgevingsplan)" }, { "naam": "Technische bouwactiviteit" },
            { "naam": "Rijksmonumentenactiviteit" }, { "naam": "Omgevingsplanactiviteit woningsplitsing" } ],
        "bouwkosten": 30000,
        "vragen": [ { "vraag": "Gaat u een rijksmonument wijzigen?", "antwoord": "Ja" } ],
        "bijlagen": [
            { "documentId": format!("{nr}-plattegrond"), "bestandsnaam": "plattegronden.pdf", "documenttype": "plattegrond", "inhoud": "PLATTEGROND v1" },
            { "documentId": format!("{nr}-machtiging"), "bestandsnaam": "machtiging.pdf", "documenttype": "machtiging", "inhoud": "MACHTIGING", "vertrouwelijk": true },
        ],
    })
}

#[tokio::test]
async fn verzoek_uit_het_omgevingsloket_tot_advies_en_kennisgeving() {
    let k = keten().await;
    let nr = "2612345";
    let zaak = format!("urn:ov:{nr}");

    // Indienen: triggerbericht, ophalen, vertalen, alle documenten ophalen.
    let r = k.loket(wolvenhoek(nr)).await;
    assert_eq!(r["afgeleverd"], true, "{r}");
    let a = k.stand(&zaak, FEMKE).await;
    assert_eq!(a["status"], "in-behandeling", "{a}");
    assert_eq!(a["aanvrager"], EIGENAAR);
    assert_eq!(a["verzoeknummer"], nr);
    assert_eq!(a["verzoektype"], "aanvraag");
    assert_eq!(
        a["activiteiten"],
        json!(["bouwen", "rijksmonument", "splitsen"]),
        "twee bouwactiviteiten worden er een"
    );
    assert_eq!(a["adres"], "Wolvenhoek 1, 's-Hertogenbosch");
    assert_eq!(
        a["nummeraanduiding"], "urn:bag:wolvenhoek-1",
        "gevonden in de BAG op postcode en huisnummer"
    );
    assert_eq!(a["monument"], "rijksmonument");
    let bijlagen = a["bijlagen"].as_array().unwrap();
    assert_eq!(bijlagen.len(), 2);
    assert_eq!(bijlagen[0]["hash"], hash(b"PLATTEGROND v1"));
    assert_eq!(bijlagen[0]["openbaar"], true);
    assert_eq!(
        bijlagen[1]["openbaar"], false,
        "vertrouwelijk in het loket, niet ter inzage"
    );
    let inhoud = bijlagen[0]["inhoud"].as_str().unwrap();
    let body = k
        .http
        .get(format!("{}{inhoud}", k.oe))
        .header(
            "authorization",
            "Bearer dev:https://id.example.nl/vera|rol=medewerker|team=vergunningen",
        )
        .send()
        .await
        .unwrap()
        .text()
        .await
        .unwrap();
    assert_eq!(body, "PLATTEGROND v1", "de bijlage is opgehaald en bewaard");
    assert_eq!(
        k.proef_get("/proef/werkmap").await,
        json!([]),
        "opgepakt, dus uit de werkmap"
    );

    let berichten = k
        .query(
            FLEUR,
            json!({ "type": "openevents.koppelbericht", "filter": "richting = 'in'" }),
        )
        .await;
    assert_eq!(berichten.len(), 1);
    assert_eq!(berichten[0]["status"], "verwerkt");
    assert_eq!(berichten[0]["zaak"], zaak);
    assert_eq!(berichten[0]["documenten"], 2);
    assert!(
        berichten[0]["bericht"].get("aanvrager").is_none(),
        "geen persoonsgegevens in het berichtenlog"
    );
    assert!(
        k.query(FEMKE, json!({ "type": "openevents.koppelbericht" }))
            .await
            .is_empty(),
        "alleen voor functioneel beheer"
    );

    // Extern advies: een samenwerking met een actieverzoek aan de veiligheidsregio. De
    // kennisgeving van de aanvraag gaat in dezelfde ronde naar DROP.
    let (s, v) = k.event(FEMKE, "nl.vng.omgevingsvergunning.aanvraag.advies-gevraagd", &zaak,
        json!({ "adviseur": "veiligheidsregio", "vraag": "Zijn de vluchtwegen voldoende bij splitsing in twee woningen?" })).await;
    assert!(s < 300, "{v}");
    let verslag = k.sync().await;
    assert_eq!(verslag["actieverzoeken"], 1, "{verslag}");
    assert_eq!(verslag["kennisgevingen"], 1, "{verslag}");
    assert_eq!(verslag["fouten"], 0, "{verslag}");
    let advies = k
        .stand(&format!("{zaak}/advies/veiligheidsregio"), FEMKE)
        .await;
    let av = advies["actieverzoek"].as_str().unwrap().to_string();
    assert!(av.starts_with("av-"), "{advies}");
    assert_eq!(advies["ontvanger"], "00000003999999991000");
    let sw = k
        .dso_get(&format!(
            "{SAMENWERKEN}/samenwerkingen/{}",
            advies["samenwerking"].as_str().unwrap()
        ))
        .await;
    assert_eq!(sw["verzoeknummer"], nr);
    assert_eq!(sw["samenwerkDoel"], "BEHANDELEN");
    let pub_ = k.stand(&format!("{zaak}/publicatie/aanvraag"), FEMKE).await;
    assert!(
        pub_["bekendmaking"]
            .as_str()
            .unwrap()
            .starts_with("https://zoek.officielebekendmakingen.nl/gmb-"),
        "{pub_}"
    );

    // Nog een ronde: niets dubbel.
    let verslag = k.sync().await;
    assert_eq!(
        (
            verslag["actieverzoeken"].clone(),
            verslag["kennisgevingen"].clone()
        ),
        (json!(0), json!(0)),
        "{verslag}"
    );

    // Aanvulling: een nieuwe tekening en een gewijzigde plattegrond; de machtiging is
    // niet veranderd en wordt niet opnieuw opgehaald.
    k.loket(json!({ "soort": "aanvullen", "verzoeknummer": nr, "toelichtingAanvulling": "Brandveiligheid toegevoegd",
        "bijlagen": [ { "documentId": format!("{nr}-plattegrond"), "bestandsnaam": "plattegronden.pdf", "documenttype": "plattegrond", "inhoud": "PLATTEGROND v2" },
                      { "documentId": format!("{nr}-brand"), "bestandsnaam": "brandveiligheid.pdf", "documenttype": "brandveiligheid", "inhoud": "BRAND" } ] })).await;
    let aanvulling = k.stand(&format!("urn:dso:bericht:in:{nr}:2"), FLEUR).await;
    assert_eq!(aanvulling["status"], "verwerkt", "{aanvulling}");
    assert_eq!(aanvulling["documenten"], 2, "alleen nieuw en gewijzigd");
    let a = k.stand(&zaak, FEMKE).await;
    assert_eq!(a["bijlagen"].as_array().unwrap().len(), 3, "{a}");
    assert_eq!(a["aanvullingen"].as_array().unwrap().len(), 1, "{a}");

    // De veiligheidsregio antwoordt met een bericht en een document.
    k.proef(
        &format!("/proef/actieverzoeken/{av}/in-behandeling"),
        json!({}),
    )
    .await;
    k.proef(&format!("/proef/actieverzoeken/{av}/gereedmelden"), json!({
        "bericht": "Positief advies, onder de voorwaarde dat de trap naar de bovenwoning een vluchtweg van 30 minuten brandwerendheid krijgt.",
        "documenten": [ { "bestandsnaam": "advies-vrd.pdf", "inhoud": "ADVIES VRD" } ] })).await;
    let verslag = k.sync().await;
    assert_eq!(verslag["antwoorden"], 1, "{verslag}");
    let advies = k
        .stand(&format!("{zaak}/advies/veiligheidsregio"), FEMKE)
        .await;
    assert_eq!(advies["status"], "gegeven", "{advies}");
    assert_eq!(advies["advies"], "positief-met-voorwaarden");
    assert!(advies["toelichting"]
        .as_str()
        .unwrap()
        .contains("vluchtweg"));
    assert_eq!(advies["documenten"].as_array().unwrap().len(), 1);
    assert_eq!(
        k.dso_get(&format!("{SAMENWERKEN}/actieverzoeken/{av}"))
            .await["status"],
        "GEREED",
        "afgesloten in het DSO-LV"
    );
    let melding = k.query(FEMKE, json!({ "type": "openevents.bericht", "filter": format!("zaak = '{zaak}/advies/veiligheidsregio'") })).await;
    assert!(
        !melding.is_empty(),
        "de behandelaar hoort dat het advies er is"
    );

    let verslag = k.sync().await;
    assert_eq!(
        verslag["antwoorden"], 0,
        "een notificatie wordt een keer verwerkt: {verslag}"
    );
}

#[tokio::test]
async fn uitgevallen_berichten_worden_opnieuw_verwerkt() {
    let k = keten().await;

    // Storing: het triggerbericht komt aan, het verzoek ophalen lukt niet.
    k.proef("/proef/storing", json!({ "aan": true })).await;
    k.loket(wolvenhoek("2700001")).await;
    let id = "urn:dso:bericht:in:2700001:1";
    let b = k.stand(id, FLEUR).await;
    assert_eq!(b["status"], "fout", "{b}");
    assert!(b["reden"].as_str().unwrap().contains("503"), "{b}");
    let (_, st) = k.oe(reqwest::Method::GET, "/dso/status", FLEUR, None).await;
    assert_eq!(st["fouten"], 1, "{st}");
    let (s, _) = k.oe(reqwest::Method::GET, "/dso/status", FEMKE, None).await;
    assert_eq!(s, 403);
    let verslag = k.sync().await;
    assert_eq!(verslag["bereikbaar"], false, "{verslag}");

    // Alleen functioneel beheer verwerkt opnieuw; na de storing lukt het.
    let pad = format!("/dso/berichten/{}/opnieuw", urlencode(id));
    let (s, _) = k.oe(reqwest::Method::POST, &pad, FEMKE, None).await;
    assert_eq!(s, 403);
    let (s, v) = k.oe(reqwest::Method::POST, &pad, FLEUR, None).await;
    assert_eq!(s, 422, "nog steeds storing: {v}");
    k.proef("/proef/storing", json!({ "aan": false })).await;
    let (s, v) = k.oe(reqwest::Method::POST, &pad, FLEUR, None).await;
    k.stil().await;
    assert_eq!(s, 200, "{v}");
    assert_eq!(v["zaak"], "urn:ov:2700001");
    let b = k.stand(id, FLEUR).await;
    assert_eq!(
        (
            b["status"].clone(),
            b["pogingen"].clone(),
            b["herverwerktDoor"].clone()
        ),
        (
            json!("verwerkt"),
            json!(3),
            json!("https://id.example.nl/fleur")
        ),
        "{b}"
    );
    let (s, _) = k.oe(reqwest::Method::POST, &pad, FLEUR, None).await;
    assert_eq!(s, 409, "wat verwerkt is, gaat niet nog eens");

    // Hetzelfde triggerbericht nog eens (het DSO-LV probeert opnieuw): een zaak.
    let r = k
        .http
        .post(format!("{}/dso/verzoeknotificatie", k.oe))
        .header("x-api-key", TRIGGER)
        .json(&json!({ "verzoeknummer": "2700001", "versie": 1, "soort": "indienen" }))
        .send()
        .await
        .unwrap();
    assert_eq!(r.json::<Value>().await.unwrap()["al"], true);
    let r = k
        .http
        .post(format!("{}/dso/verzoeknotificatie", k.oe))
        .header("x-api-key", "fout")
        .json(&json!({ "verzoeknummer": "2700001", "versie": 1, "soort": "indienen" }))
        .send()
        .await
        .unwrap();
    assert_eq!(r.status().as_u16(), 401);

    // Een activiteit die de gemeente niet kent: uitgevallen, met een reden die zegt wat te doen.
    let mut v = wolvenhoek("2700002");
    v["activiteiten"] = json!([ { "naam": "Mijnbouwactiviteit" } ]);
    k.loket(v).await;
    let b = k.stand("urn:dso:bericht:in:2700002:1", FLEUR).await;
    assert_eq!(b["status"], "fout");
    assert!(
        b["reden"].as_str().unwrap().contains("Mijnbouwactiviteit"),
        "{b}"
    );
    let fout = k
        .query(
            FLEUR,
            json!({ "type": "openevents.koppelbericht", "filter": "status = 'fout'" }),
        )
        .await;
    assert_eq!(fout.len(), 1);
}

#[tokio::test]
async fn doorsturen_weigeren_en_intrekken() {
    let k = keten().await;

    // Niet bevoegd: via het DSO-LV door naar de provincie.
    k.loket(wolvenhoek("2800001")).await;
    let (s, v) = k.event(FEMKE, "nl.vng.omgevingsvergunning.aanvraag.doorgestuurd", "urn:ov:2800001",
        json!({ "oin": "00000003999999994000", "naam": "Provincie Proefland", "reden": "Provinciaal monument met provinciale bevoegdheid" })).await;
    assert!(s < 300, "{v}");
    let verslag = k.sync().await;
    assert_eq!(verslag["doorgestuurd"], 1, "{verslag}");
    let a = k.stand("urn:ov:2800001", FEMKE).await;
    assert_eq!(a["status"], "doorgestuurd");
    assert!(a["doorgestuurdOp"].is_string(), "{a}");
    let door = k.proef_get("/proef/doorgestuurd").await;
    assert_eq!(door[0]["oin"], "00000003999999994000", "{door}");
    let taken = k.query(FEMKE, json!({ "type": "openevents.taak", "filter": "zaak = 'urn:ov:2800001' AND status = 'open'" })).await;
    assert!(
        taken.iter().all(|t| t["naam"] != "beoordelen"),
        "geen werk meer voor deze gemeente: {taken:?}"
    );

    // Het waterschap weigert het actieverzoek: de behandelaar duidt het.
    k.loket(wolvenhoek("2800002")).await;
    let zaak = "urn:ov:2800002";
    k.event(
        FEMKE,
        "nl.vng.omgevingsvergunning.aanvraag.advies-gevraagd",
        zaak,
        json!({ "adviseur": "waterschap", "vraag": "Raakt de uitbreiding de kade?" }),
    )
    .await;
    k.sync().await;
    let av = k.stand(&format!("{zaak}/advies/waterschap"), FEMKE).await["actieverzoek"]
        .as_str()
        .unwrap()
        .to_string();
    k.proef(
        &format!("/proef/actieverzoeken/{av}/weigeren"),
        json!({ "bericht": "Dit perceel ligt buiten ons beheergebied." }),
    )
    .await;
    k.sync().await;
    let advies = k.stand(&format!("{zaak}/advies/waterschap"), FEMKE).await;
    assert_eq!(advies["advies"], "zie-toelichting", "{advies}");
    assert!(advies["toelichting"].as_str().unwrap().contains("weigerde"));
    let duiden = k.query(FEMKE, json!({ "type": "openevents.taak", "filter": format!("zaak = '{zaak}' AND naam = 'advies-duiden-waterschap'") })).await;
    assert_eq!(duiden.len(), 1, "een taak om het antwoord te duiden");
    let (s, v) = k.event(FEMKE, "nl.vng.omgevingsvergunning.advies.geduid", &format!("{zaak}/advies/waterschap"),
        json!({ "advies": "positief", "toelichting": "Buiten beheergebied, dus geen belang van het waterschap." })).await;
    assert!(s < 300, "{v}");
    assert_eq!(
        k.stand(&format!("{zaak}/advies/waterschap"), FEMKE).await["advies"],
        "positief"
    );

    // De aanvrager trekt in via het Omgevingsloket.
    k.loket(json!({ "soort": "intrekken", "verzoeknummer": "2800002" }))
        .await;
    assert_eq!(k.stand(zaak, FEMKE).await["status"], "ingetrokken");
}

#[test]
fn oordeel_uit_een_bericht() {
    assert_eq!(oordeel("Wij adviseren positief."), "positief");
    assert_eq!(oordeel("Geen bezwaar."), "positief");
    assert_eq!(
        oordeel("Akkoord, mits de vluchtweg brandwerend is."),
        "positief-met-voorwaarden"
    );
    assert_eq!(
        oordeel("Geen bezwaar, onder voorwaarde van een archeologisch onderzoek."),
        "positief-met-voorwaarden"
    );
    assert_eq!(
        oordeel("Wij adviseren negatief: de kade wordt aangetast."),
        "negatief"
    );
    assert_eq!(oordeel("Zie de bijlage."), "zie-toelichting");
    assert_eq!(
        oordeel("Positief voor de dakkapel, negatief voor de splitsing."),
        "zie-toelichting"
    );
}
