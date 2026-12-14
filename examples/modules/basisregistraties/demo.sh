#!/usr/bin/env bash
# Demodata voor de basisregistraties (BRP, BAG, RDW) in Demodam: het gezin Jansen op de
# Kerkstraat, Els met een leaseauto, Karel op Molenweg 10B, adressen met huisletters en
# toevoegingen, en het parkeergebied Centrum. Nodig: dev-modus en OPENEVENTS_ADMINS=urn:admin.
#   examples/modules/basisregistraties/demo.sh [http://localhost:8080]
set -euo pipefail
BASE="${1:-http://localhost:8080}"
DIR="$(cd "$(dirname "$0")" && pwd)"
# Eén handeling per profiel: het vergunningsgebied (parkeren), dan BRP, BAG en RDW.
python3 - "$DIR/demo.json" <<'PY' | while read -r ev; do
import json, sys
groepen = {"nl.vng.parkeren.gebied.vastgesteld": [], "nl.vng.basisregistraties.ingeschreven": []}
for r in json.load(open(sys.argv[1])):
    r = dict(r); rid = r.pop("id"); ty = r.pop("type")
    actie = "nl.vng.parkeren.gebied.vastgesteld" if ty.startswith("nl.vng.parkeren.") else "nl.vng.basisregistraties.ingeschreven"
    groepen[actie].append({"resourceId": rid, "type": ty, "resourceData": r})
for actie, commits in groepen.items():
    print(json.dumps({"specversion": "1.0", "id": "demo-" + actie, "source": "urn:seed", "type": actie,
        "subject": commits[0]["resourceId"], "data": {"commits": commits}}))
PY
  curl -fsS "$BASE/events" -H 'authorization: Bearer dev:urn:admin' -H 'content-type: application/json' -d "$ev" > /dev/null
done
echo "basisregistraties: demodata geladen"
