"""Small, offline, paragraph-only demo renderer. No office engine, macros or remote assets."""
import base64
import datetime
import io
import json
import sys
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from xml.sax.saxutils import escape
from zoneinfo import ZoneInfo

from docx import Document
from docx.shared import Mm, Pt
from lxml import etree as xml
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
LIMIT = 1024 * 1024
TEMPLATE = Path(__file__).with_name("uitnodiging.txt").read_text(encoding="utf-8")
font = TTFont("Brief", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")
pdfmetrics.registerFont(font)


def require(ok):
    if not ok:
        raise ValueError("Gebruik een eenvoudige brief met uitsluitend tekst en alinea’s.")


def paragraphs(blob):
    # Read a single supported part, never extract the package to disk or interpret relationships.
    require(0 < len(blob) <= LIMIT)
    with zipfile.ZipFile(io.BytesIO(blob)) as archive:
        names = archive.namelist()
        require(len(names) <= 100 and names.count("word/document.xml") == 1)
        require(not any(n.startswith(("word/header", "word/footer", "word/media/",
                                      "word/embeddings/", "word/vba", "word/comments")) for n in names))
        require(sum(p.file_size for p in archive.infolist()) <= 8 * LIMIT)
        require(archive.getinfo("word/document.xml").file_size <= LIMIT // 2)
        raw = archive.read("word/document.xml")
    tree = xml.fromstring(raw, xml.XMLParser(no_network=True, resolve_entities=False,
                                            load_dtd=False, huge_tree=False))
    require(not tree.getroottree().docinfo.doctype and tree.tag == W+"document")
    body = tree.find(W+"body")
    require(body is not None)
    lines = []
    for p in body:
        if p.tag == W+"sectPr":
            continue
        require(p.tag == W+"p" and p.find(".//"+W+"numPr") is None)
        line = []
        for r in p:
            if r.tag in (W+"pPr", W+"proofErr", W+"bookmarkStart", W+"bookmarkEnd"):
                continue
            require(r.tag == W+"r")
            for t in r:
                if t.tag in (W+"rPr", W+"lastRenderedPageBreak"):
                    continue
                require(t.tag == W+"t")
                line.append(t.text or "")
        lines.append("".join(line))
    return lines


def invitation(data):
    when = datetime.datetime.fromisoformat(data["datum"])
    require(when.tzinfo is not None)
    date = when.astimezone(ZoneInfo("Europe/Amsterdam")).strftime("%d-%m-%Y om %H:%M uur")
    for field in ("besluit", "locatie"):
        require(isinstance(data[field], str) and 0 < len(data[field]) < 200 and data[field].isprintable())
    return TEMPLATE.format(besluit=data["besluit"], datum=date, locatie=data["locatie"]).splitlines()


def render(data):
    lines = paragraphs(base64.b64decode(data["docx"], validate=True)) if "docx" in data else invitation(data)
    require(0 < len(lines) <= 100 and 0 < len("".join(lines).strip()) <= 20000)
    require(all(line.isprintable() and all(ord(c) in font.face.charWidths for c in line) for line in lines))
    # Rebuild a fresh editable document; no active/unreviewed parts travel with the text.
    doc = Document()
    section = doc.sections[0]
    section.page_width = Mm(210)
    section.page_height = Mm(297)
    style = doc.styles["Normal"]
    style.font.name = "DejaVu Sans"
    style.font.size = Pt(11)
    style.paragraph_format.space_after = Pt(4)
    flow = []
    for line in lines:
        title = line.startswith("Uitnodiging voor")
        doc.add_paragraph(line, "Heading 1" if title else "Normal")
        ps = ParagraphStyle("tekst", fontName="Brief", fontSize=17 if title else 11,
                            textColor="#154273" if title else "#1a2734",
                            leading=24 if title else 16, spaceAfter=5)
        flow.append(Paragraph(escape(line), ps) if line.strip() else Spacer(1, 10))
    word, pdf = io.BytesIO(), io.BytesIO()
    doc.save(word)

    def footer(canvas, _doc):
        canvas.setFont("Brief", 9)
        canvas.drawString(72, 38, "Fictieve proefbrief  /  Niet verzenden")
        canvas.drawRightString(A4[0]-72, 38, str(canvas.getPageNumber()))

    SimpleDocTemplate(pdf, pagesize=A4, title="Uitnodiging hoorzitting").build(
        flow, onFirstPage=footer, onLaterPages=footer)
    return {k: base64.b64encode(v.getvalue()).decode() for k, v in (("docx", word), ("pdf", pdf))}


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(8)

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", "0"))
            require(self.path == "/render" and 0 < size < 2 * LIMIT)
            result = json.dumps(render(json.loads(self.rfile.read(size)))).encode()
        except Exception:
            self.send_error(422)
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(result)))
        self.end_headers()
        self.wfile.write(result)


if __name__ == "__main__":
    HTTPServer((sys.argv[1] if len(sys.argv) > 1 else "127.0.0.1", 8211), Handler).serve_forever()
