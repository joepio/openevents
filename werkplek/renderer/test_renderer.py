import base64
import io
import unittest
from docx import Document
from renderer import paragraphs, render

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
