"""Controleer het voorbeeld en de vaste uitkomsten, niet de runtime of CQL2."""
import json
from copy import deepcopy
from pathlib import Path

from jsonschema import Draft202012Validator

HERE = Path(__file__).parent


def read(name):
    return (HERE / name).read_text(encoding="utf-8")


def check(ok, message):
    if not ok:
        raise ValueError(message)


def projections(register, validator):
    validator.validate(register)
    names = set(register["schema"]["properties"])
    excluded = set(register["excluded"])
    check(excluded <= names, "Onbekend uitgesloten veld")
    purposes = {}
    for p in register["purposes"]:
        key = (p["id"], p["version"])
        check(key not in purposes, f"Dubbele doelversie: {key}")
        check(register["subjectType"] in p["access"], f"Verkeerd type: {key}")
        rule = p["access"][register["subjectType"]]
        if rule["fields"] == "*":
            check(p["id"] == "https://example.org/doelen/behandelen"
                  and p["actor"] == "actor('rol') = 'behandelaar'"
                  and rule["read"] == "behandelaar = actor()",
                  "Alleen de toegewezen behandelaar krijgt * in deze proef")
            purposes[key] = names - excluded
        else:
            fields = set(rule["fields"])
            check(fields <= names - excluded, f"Onbekend of uitgesloten veld: {key}")
            purposes[key] = fields
    views = {}
    for b in register["bindings"]:
        key = (b["purpose"], b["version"])
        check(key in purposes, f"Ontbrekende doelversie: {key}")
        check(b["workflow"] not in views, "Dubbelzinnige werkstap")
        views[b["workflow"]] = purposes[key]
    return views


if __name__ == "__main__":
    schema = json.loads(read("register.schema.json"))
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema, format_checker=Draft202012Validator.FORMAT_CHECKER)
    register = json.loads(read("register.json"))
    views = projections(register, validator)
    fields = set(register["schema"]["properties"])
    for field in sorted(fields):
        readers = [name for name, view in views.items() if field in view]
        print(field, ", ".join(readers) or "geen lezer")
        check(readers or field in register["excluded"], f"Onbedoeld onleesbaar: {field}")

    # Statische verwachtingen bij een geslaagde actor- en zaaktoets.
    fixture = json.loads(read("verkenner.html").split('id="fixtures">', 1)[1].split("</script>", 1)[0])
    Draft202012Validator.check_schema(register["schema"])
    Draft202012Validator(register["schema"]).validate(fixture["zaak"])
    check(set(fixture["zaak"]) == fields, "Voorbeeldzaak dekt niet elk veld")
    check(views == {k: set(v) for k, v in fixture["views"].items()}, "Projecties wijken af")
    check(set(fixture["conceptStatus"]) == views["statuscontact"] | {"behandelaar"}, "Concept wijkt af")

    # Nieuwe gewone velden worden niet automatisch zichtbaar in beperkte weergaven.
    successor = deepcopy(register)
    successor["version"] = "1.1.0"
    successor["schema"]["$id"] = "https://example.org/schema/zaak/1.1.0"
    successor["schema"]["properties"]["notitie"] = {"type": "string"}
    successor["schema"]["properties"]["geheim"] = {"type": "string"}
    successor["excluded"].append("geheim")
    updated = projections(successor, validator)
    check(updated == {**views, "werkvoorraad": views["werkvoorraad"] | {"notitie"}},
          "Onverwachte projectie na schemawijziging")

    # Proefstad importeert zonder lokale rechten en koppelt daarna alleen statusvragen.
    imported = dict(register, bindings=[])
    check(projections(imported, validator) == {}, "Import kent automatisch rechten toe")
    imported["bindings"].append({
        "workflow": "balie",
        "purpose": "https://example.org/doelen/statusvraag",
        "version": "1.0.0",
        "processingActivity": "https://example.org/proefstad/verwerkingen/balie",
    })
    check(projections(imported, validator) == {"balie": views["statuscontact"]}, "Verkeerde lokale koppeling")

    # De fictieve werkcontext sluit aan op dezelfde werkstap, zaak en doelversie.
    claims = json.loads(read("werkcontext-statusvraag.json"))
    context = claims["workContext"]
    check(context["version"] == "0.1.0", "Verkeerde versie van het werkcontextcontract")
    check(claims["iat"] < claims["exp"] <= claims["iat"] + 120, "Geldigheidsvenster te ruim")
    check(context["vraagZaak"] == {
        "type": register["subjectType"],
        "id": fixture["zaak"]["identificatie"],
    }, "Werkcontext wijst niet naar de fictieve zaak")
    check(views[context["workflow"]] == set(fixture["views"]["statuscontact"]),
          "Werkcontext kiest niet de beperkte veldenset")
