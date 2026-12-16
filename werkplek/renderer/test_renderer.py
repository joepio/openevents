import base64
import io
import json
import unittest
from pathlib import Path
from docx import Document
from reportlab import rl_config
from renderer import lees, paragraphs, render, waarde

DATA = dict(besluit="VG-2026-1", locatie="Raadzaal & hal", datum="2027-01-15T09:00:00Z")


class Invitation(unittest.TestCase):
    def test_edit(self):
        docx = base64.b64decode(render(DATA)["docx"])
        text = " ".join(paragraphs(docx))
        self.assertIn("VG-2026-1", text)
        self.assertIn("Raadzaal & hal", text)
        self.assertIn("15-01-2027 om 10:00 uur", text)
        edited = Document(io.BytesIO(docx))
        edited.add_paragraph("De ingang is naast de bibliotheek.")
        buf = io.BytesIO()
        edited.save(buf)
        result = render({"docx": base64.b64encode(buf.getvalue())})
        self.assertTrue(base64.b64decode(result["pdf"]).startswith(b"%PDF-"))
        self.assertEqual(paragraphs(base64.b64decode(result["docx"]))[-1],
                         "De ingang is naast de bibliotheek.")

    def test_unsupported_content(self):
        doc = Document()
        doc.add_table(rows=2, cols=1)
        buf = io.BytesIO()
        doc.save(buf)
        with self.assertRaises(ValueError):
            paragraphs(buf.getvalue())

    def test_missing_location_or_timezone(self):
        for bad in (dict(locatie=None), dict(datum="2027-01-15")):
            with self.assertRaises(ValueError):
                render({**DATA, **bad})


def alinea(*content):
    return {"type": "paragraph", "content": list(content)}


def t(s, *marks):
    return {"type": "text", "text": s, **({"marks": [{"type": m} for m in marks]} if marks else {})}


def lijst(soort, *items):
    return {"type": soort, "content": [{"type": "listItem", "content": list(i)} for i in items]}


BRIEF = {"type": "doc", "content": [
    {"type": "heading", "attrs": {"level": 2}, "content": [t("Uw hoorzitting")]},
    alinea(t("Kom "), t("op tijd", "bold"), t(" naar de "), t("zaal", "italic", "underline"), t("."),
           {"type": "hardBreak"}, t("Tot dan & daarna <niet>.")),
    lijst("orderedList", [alinea(t("Een"))],
          [alinea(t("Twee")), lijst("bulletList", [alinea(t("Onder twee"))]), ], [alinea(t("Drie"))]),
    {"type": "paragraph"},
    lijst("orderedList", [alinea(t("Weer een"))]),
    alinea(t("Tussendoor")),
    {**lijst("orderedList", [alinea(t("Verder bij twee"))]), "attrs": {"start": 2}},
]}


class Editor(unittest.TestCase):
    def test_docx_keeps_structure(self):
        uit = render({"inhoud": BRIEF})
        docx = base64.b64decode(uit["docx"])
        self.assertEqual(lees(docx), BRIEF)
        # And once more, as if a caseworker uploads the download unchanged.
        self.assertEqual(render({"docx": uit["docx"]})["inhoud"], BRIEF)
        # Every numbered list has its own numbering.
        doc = Document(io.BytesIO(docx))
        nums = {p._p.pPr.numPr.numId.val for p in doc.paragraphs if p.style.name == "List Number"}
        self.assertEqual(len(nums), 3)

    def test_fields(self):
        inhoud = {"type": "doc", "content": [alinea(t("Op "), {"type": "veld", "attrs": {"naam": "d"}})]}
        uit = render({"inhoud": inhoud, "waarden": {"d": {"soort": "datumtijd", "waarde": DATA["datum"]}}})
        self.assertEqual(paragraphs(base64.b64decode(uit["docx"])), ["Op 15 januari 2027 om 10:00 uur"])
        self.assertEqual(uit["inhoud"], inhoud)  # fields stay fields in the editable text
        with self.assertRaises(KeyError):
            render({"inhoud": inhoud, "waarden": {}})
        # A deadline keeps its own date; today is the date in the Netherlands.
        self.assertEqual(waarde({"soort": "datum", "waarde": "2027-03-10T23:59:59.000Z"}), "10 maart 2027")
        self.assertEqual(waarde({"soort": "vandaag", "waarde": "2027-03-31T23:30:00Z"}), "1 april 2027")

    def test_address_keeps_its_lines(self):
        self.addCleanup(setattr, rl_config, "invariant", rl_config.invariant)
        rl_config.invariant = 1  # no date or random id, so equal letters are equal files
        veld = {"type": "veld", "attrs": {"naam": "a"}}
        adres = "Kerkstraat  1\n1234 AB DEMODAM"
        uit = render({"inhoud": {"type": "doc", "content": [alinea(veld)]}, "waarden": {"a": {"soort": "regels", "waarde": adres}}})
        self.assertTrue(base64.b64decode(uit["pdf"]).startswith(b"%PDF-"))
        self.assertEqual(paragraphs(base64.b64decode(uit["docx"])), ["Kerkstraat 1\n1234 AB DEMODAM"])
        # In the PDF too: the same letter as one with a line break typed in.
        getypt = {"type": "doc", "content": [alinea(t("Kerkstraat 1"), {"type": "hardBreak"}, t("1234 AB DEMODAM"))]}
        self.assertEqual(uit["pdf"], render({"inhoud": getypt})["pdf"])
        # Any other value with a line break is running text.
        uit = render({"inhoud": {"type": "doc", "content": [alinea(veld)]}, "waarden": {"a": {"soort": "tekst", "waarde": adres}}})
        self.assertEqual(paragraphs(base64.b64decode(uit["docx"])), ["Kerkstraat 1 1234 AB DEMODAM"])

    def test_house_styles(self):
        stijlen = json.loads((Path(__file__).parents[2] / "crates/openevents-server/src/huisstijlen.json").read_text())
        pdfs = set()
        for stijl in stijlen:
            uit = render({"inhoud": BRIEF, "huisstijl": stijl})
            pdfs.add(uit["pdf"])
            docx = base64.b64decode(uit["docx"])
            # The letterhead is not part of the text: it never comes back with an upload.
            self.assertEqual(lees(docx), BRIEF)
            kop = "".join(Document(io.BytesIO(docx)).sections[0].first_page_header._element.itertext())
            self.assertEqual(stijl["gemeente"] in kop, stijl["kop"] != "geen")
        self.assertEqual(len(pdfs), len(stijlen))

    def test_pasted_spaces(self):
        uit = render({"inhoud": {"type": "doc", "content": [alinea(t("a\u00a0b\tc\u200b"))]}})
        self.assertEqual(paragraphs(base64.b64decode(uit["docx"])), ["a b c"])

    def test_unknown_nodes_and_marks(self):
        for node in ({"type": "image", "attrs": {"src": "http://example.nl"}}, alinea(t("x", "link")),
                     {"type": "heading", "attrs": {"level": 7}, "content": [t("x")]}):
            with self.assertRaises(ValueError):
                render({"inhoud": {"type": "doc", "content": [node]}})
