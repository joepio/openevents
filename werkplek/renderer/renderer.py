"""Small, offline letter renderer: one document tree in, DOCX and PDF out.

No office engine, macros or remote assets. The tree is the JSON of the editor
(TipTap/ProseMirror) limited to what a letter needs: headings, paragraphs, lists,
bold, italic, underline, line breaks and fill-in fields. The same set is read back
from a DOCX, so a letter survives a round trip through a word processor.
"""
import base64
import datetime
import io
import json
import os
import re
import sys
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from xml.sax.saxutils import escape
from zoneinfo import ZoneInfo

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor
from lxml import etree as xml
from PIL import Image, ImageDraw
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (BaseDocTemplate, Frame, ListFlowable, ListItem, NextPageTemplate,
                                PageTemplate, Paragraph, Spacer)

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
LIMIT = 1024 * 1024
DIEPTE = 3
TEMPLATE = Path(__file__).with_name("uitnodiging.txt").read_text(encoding="utf-8")
FONTS = os.environ.get("RENDERER_FONTS", "/usr/share/fonts/truetype/dejavu")+"/DejaVu"
# House style font: the file for PDF, and a font most offices have for the DOCX.
LETTERS = {"sans": ("Sans", "Oblique", "Verdana"), "serif": ("Serif", "Italic", "Georgia"),
           "smal": ("SansCondensed", "Oblique", "Arial Narrow")}
for naam, (bestand, schuin, _) in LETTERS.items():
    delen = (naam, naam+"-B", naam+"-I", naam+"-BI")
    for deel, achter in zip(delen, ("", "-Bold", "-"+schuin, "-Bold"+schuin)):
        pdfmetrics.registerFont(TTFont(deel, FONTS + bestand + achter + ".ttf"))
    pdfmetrics.registerFontFamily(naam, *delen)
BASIS = {"id": "basis", "gemeente": "", "hoofd": "#154273", "accent": "#01689b", "lettertype": "sans",
         "kop": "geen", "contact": "", "logo": []}
WATERMERK = "Fictieve proefbrief  /  Niet verzenden"
MARKS = {"bold": "b", "italic": "i", "underline": "u"}
KOP = {1: 17, 2: 14, 3: 12}
MAANDEN = ("januari februari maart april mei juni juli augustus september oktober "
           "november december").split()


def require(ok):
    if not ok:
        raise ValueError("Gebruik alleen koppen, alinea’s, lijsten, vet, cursief en onderstreept.")


# ---------- the document tree ----------

def p(*content, **attrs):
    return {"type": "paragraph", **({"content": list(content)} if content else {}), **attrs}


def tekst(s, marks=()):
    return {"type": "text", "text": s, **({"marks": [{"type": m} for m in marks]} if marks else {})}


def waarde(veld):
    """Format a typed value the way a letter writes it."""
    ruw = veld["waarde"]
    require(isinstance(ruw, str) and 0 < len(ruw) <= 4000)
    if veld["soort"] in ("tekst", "regels"):
        return ruw
    if veld["soort"] == "datum":
        # A calendar date. Deadlines are stored as the last second of the day in UTC;
        # converting those to local time would put the next day in the letter.
        when = datetime.date.fromisoformat(ruw[:10])
        return f"{when.day} {MAANDEN[when.month-1]} {when.year}"
    require(veld["soort"] in ("vandaag", "datumtijd"))
    when = datetime.datetime.fromisoformat(ruw)
    require(when.tzinfo is not None)
    when = when.astimezone(ZoneInfo("Europe/Amsterdam"))
    dag = f"{when.day} {MAANDEN[when.month-1]} {when.year}"
    return dag if veld["soort"] == "vandaag" else f"{dag} om {when:%H:%M} uur"


def runs(node, waarden, font):
    """The inline content of a block as (text, marks); a line break is "\\n"."""
    uit = []
    for kind in node.get("content", []):
        marks = [m["type"] for m in kind.get("marks", [])]
        require(all(m in MARKS for m in marks))
        if kind["type"] == "text":
            require(isinstance(kind["text"], str))
            # Pasted text brings tabs, hard spaces and invisible characters.
            s = re.sub("[\u200b\u00ad\ufeff]", "", re.sub("[\t\r\n\u00a0\u202f]", " ", kind["text"]))
            require(s.isprintable())
        elif kind["type"] == "veld":
            # A case value may hold line breaks; in a letter that is running text,
            # except for an address, which keeps its lines.
            veld = waarden[kind["attrs"]["naam"]]
            s = "\n".join(" ".join(r.split()) for r in waarde(veld).splitlines())
            if veld["soort"] != "regels":
                s = " ".join(s.split())
            require(all(r.isprintable() for r in s.split("\n")))
        else:
            require(kind["type"] == "hardBreak")
            s = "\n"
        require(all(c == "\n" or ord(c) in font.face.charWidths for c in s))
        uit.append((s, tuple(m for m in MARKS if m in marks)))
    return uit


def blokken(inhoud, waarden, stijl=BASIS):
    """Validate the tree once and flatten it to what both writers need."""
    require(inhoud.get("type") == "doc")
    uit, lijsten = [], [0]
    font = pdfmetrics.getFont(stijl["lettertype"])

    def loop(nodes, diepte, lijst):
        eerste = True
        for node in nodes:
            soort = node["type"]
            if soort in ("bulletList", "orderedList"):
                require(diepte < DIEPTE)
                lijsten[0] += 1
                start = (node.get("attrs") or {}).get("start") or 1
                require(isinstance(start, int) and 0 < start < 1000)
                deze = {"nr": lijsten[0], "soort": soort, "diepte": diepte + 1, "start": start}
                for item in node["content"]:
                    require(item["type"] == "listItem" and item["content"][0]["type"] == "paragraph")
                    loop(item["content"], diepte + 1, deze)
                continue
            require(soort == "paragraph" or (soort == "heading" and lijst is None))
            niveau = node["attrs"]["level"] if soort == "heading" else 0
            require(niveau in (0, 1, 2, 3))
            uit.append({"runs": runs(node, waarden, font), "kop": niveau, "lijst": lijst, "eerste": eerste})
            eerste = False

    loop(inhoud["content"], 0, None)
    alles = "".join(s for b in uit for s, _ in b["runs"])
    require(0 < len(uit) <= 400 and 0 < len(alles.strip()) <= 40000)
    return uit


# ---------- reading a DOCX ----------

def lees(blob):
    # Read the supported parts, never extract the package to disk or interpret relationships.
    require(0 < len(blob) <= LIMIT)
    with zipfile.ZipFile(io.BytesIO(blob)) as archive:
        names = archive.namelist()
        require(len(names) <= 100 and names.count("word/document.xml") == 1)
        # Header, footer and logo come from the house style on every render, so those parts are
        # not read. A picture in the text itself is still refused below.
        require(not any(n.startswith(("word/embeddings/", "word/vba", "word/comments")) for n in names))
        require(sum(f.file_size for f in archive.infolist()) <= 8 * LIMIT)

        def deel(naam):
            require(archive.getinfo(naam).file_size <= LIMIT // 2)
            boom = xml.fromstring(archive.read(naam), xml.XMLParser(
                no_network=True, resolve_entities=False, load_dtd=False, huge_tree=False))
            require(not boom.getroottree().docinfo.doctype)
            return boom
        tree = deel("word/document.xml")
        nummers = deel("word/numbering.xml") if names.count("word/numbering.xml") == 1 else None
    require(tree.tag == W+"document")
    body = tree.find(W+"body")
    require(body is not None)

    def val(el, pad):
        hit = el.find(pad) if el is not None else None
        return None if hit is None else hit.get(W+"val")

    def genummerd(num, niveau):
        if nummers is None:
            return False
        abstract = val(nummers.find(f"{W}num[@{W}numId='{int(num)}']"), W+"abstractNumId")
        if abstract is None:
            return False
        lvl = nummers.find(f"{W}abstractNum[@{W}abstractNumId='{int(abstract)}']/{W}lvl[@{W}ilvl='{niveau}']")
        return val(lvl, W+"numFmt") not in (None, "bullet", "none")

    def begin(num):
        el = nummers.find(f"{W}num[@{W}numId='{int(num)}']") if nummers is not None and num else None
        return int(val(el, f"{W}lvlOverride/{W}startOverride") or 1)

    doc, stapel = [], []  # stapel: open lists as (kind, numId, node)
    for para in body:
        if para.tag == W+"sectPr":
            continue
        require(para.tag == W+"p")
        content = []
        for r in para:
            if r.tag in (W+"pPr", W+"proofErr", W+"bookmarkStart", W+"bookmarkEnd"):
                continue
            require(r.tag == W+"r")
            rpr = r.find(W+"rPr")

            def aan(tag):
                el = rpr.find(W+tag) if rpr is not None else None
                return el is not None and el.get(W+"val") not in ("0", "false", "none", "off")
            marks = [m for m, tag in MARKS.items() if aan(tag)]
            for t in r:
                if t.tag in (W+"rPr", W+"lastRenderedPageBreak"):
                    continue
                if t.tag == W+"br" and t.get(W+"type") in (None, "textWrapping"):
                    content.append({"type": "hardBreak"})
                    continue
                require(t.tag == W+"t")
                if t.text:
                    # Word splits one sentence over many runs; join equal neighbours.
                    nieuw = tekst(t.text, marks)
                    if content and content[-1].get("marks") == nieuw.get("marks") and content[-1]["type"] == "text":
                        content[-1]["text"] += t.text
                    else:
                        content.append(nieuw)
        ppr = para.find(W+"pPr")
        stijl = val(ppr, W+"pStyle") or ""
        num = val(ppr, f"{W}numPr/{W}numId")
        lijst = re.fullmatch(r"List(Bullet|Number)([23]?)", stijl)
        if (num and num != "0") or lijst:
            niveau = int(val(ppr, f"{W}numPr/{W}ilvl") or 0)
            if lijst and lijst[2]:
                niveau = int(lijst[2]) - 1
            soort = "orderedList" if (lijst[1] == "Number" if lijst else genummerd(num, niveau)) else "bulletList"
            niveau = min(niveau, len(stapel))  # a skipped level has no parent item
            require(niveau < DIEPTE)
            while len(stapel) > niveau + 1:
                stapel.pop()
            if len(stapel) == niveau + 1 and stapel[-1][:2] != (soort, num):
                stapel.pop()
            if len(stapel) == niveau:
                node = {"type": soort, "content": []}
                start = begin(num) if soort == "orderedList" else 1
                if start > 1:
                    node["attrs"] = {"start": start}
                (stapel[-1][2]["content"][-1]["content"] if stapel else doc).append(node)
                stapel.append((soort, num, node))
            stapel[-1][2]["content"].append({"type": "listItem", "content": [p(*content)]})
            continue
        kop = re.fullmatch(r"(?:Heading|Kop)([1-3])", stijl)
        if stapel and stijl.startswith("ListContinue"):
            stapel[-1][2]["content"][-1]["content"].append(p(*content))
            continue
        stapel = []
        doc.append({"type": "heading", "attrs": {"level": int(kop[1])}, "content": content}
                   if kop and content else p(*content))
    return {"type": "doc", "content": doc}


def paragraphs(blob):
    """The plain text of every paragraph, for checks."""
    return ["".join(s for s, _ in b["runs"]) for b in blokken(lees(blob), {})]


# ---------- the default letter ----------

def invitation(data):
    for field in ("besluit", "locatie"):
        require(isinstance(data[field], str) and 0 < len(data[field]) < 200 and data[field].isprintable())
    when = datetime.datetime.fromisoformat(data["datum"])
    require(when.tzinfo is not None)
    date = when.astimezone(ZoneInfo("Europe/Amsterdam")).strftime("%d-%m-%Y om %H:%M uur")
    lines = TEMPLATE.format(besluit=data["besluit"], datum=date, locatie=data["locatie"]).splitlines()
    return {"type": "doc", "content": [
        {"type": "heading", "attrs": {"level": 1}, "content": [tekst(line)]}
        if line.startswith("Uitnodiging voor") else p(*([tekst(line)] if line else [])) for line in lines]}


# ---------- writing ----------

def kleur(stijl, naam):
    return "#ffffff" if naam == "wit" else stijl[naam]


def logo_png(stijl):
    """The logo for Word, which does not read our shapes. Drawn large for sharp print."""
    n = 10
    beeld = Image.new("RGBA", (48*n, 48*n))
    pen = ImageDraw.Draw(beeld)
    for v in stijl["logo"]:
        if v["vorm"] == "cirkel":
            x, y, r = v["x"]*n, v["y"]*n, v["r"]*n
            pen.ellipse((x-r, y-r, x+r, y+r), fill=kleur(stijl, v["kleur"]))
        else:
            pen.polygon([(x*n, y*n) for x, y in v["punten"]], fill=kleur(stijl, v["kleur"]))
    buf = io.BytesIO()
    beeld.save(buf, "PNG")
    buf.seek(0)
    return buf


def kop_docx(doc, stijl):
    section = doc.sections[0]
    section.different_first_page_header_footer = True
    rgb = RGBColor.from_string(stijl["hoofd"][1:].upper())
    kop = section.first_page_header
    para = kop.paragraphs[0]
    if stijl["kop"] == "balk":
        # A coloured table cell: unlike paragraph shading, previews outside Word draw it too.
        breed = section.page_width - section.left_margin - section.right_margin
        tabel = kop.add_table(1, 1, breed)
        tabel.autofit = False
        cel = tabel.cell(0, 0)
        cel.width = breed
        kop._element.append(para._p)  # the table first, then the empty line Word wants after it
        vlak = OxmlElement("w:shd")
        for attr, waarde_ in (("val", "clear"), ("color", "auto"), ("fill", stijl["hoofd"][1:])):
            vlak.set(qn("w:"+attr), waarde_)
        cel._tc.get_or_add_tcPr().append(vlak)
        para = cel.paragraphs[0]
        para.paragraph_format.space_before = Pt(8)
    para.alignment = {"midden": 1, "rechts": 2}.get(stijl["kop"], 0)
    para.paragraph_format.space_after = Pt(8 if stijl["kop"] == "balk" else 28)
    para.add_run().add_picture(logo_png(stijl), height=Mm(15))
    naam = para.add_run(("\n" if stijl["kop"] == "midden" else "   ") + stijl["gemeente"])
    naam.bold = True
    naam.font.size = Pt(16)
    naam.font.color.rgb = rgb
    if stijl["kop"] == "balk":
        naam.font.color.rgb = RGBColor(255, 255, 255)
    for voet in (section.first_page_footer, section.footer):
        for i, (regel, k) in enumerate(((stijl["contact"], rgb), (WATERMERK, RGBColor(0x55, 0x55, 0x55)))):
            para = voet.paragraphs[0] if i == 0 else voet.add_paragraph()
            run = para.add_run(regel)
            run.font.size = Pt(8)
            run.font.color.rgb = k


def schrijf_docx(inhoud, stijl=BASIS):
    # Build a fresh document; no active or unreviewed parts of an upload travel along.
    doc = Document()
    section = doc.sections[0]
    section.page_width = Mm(210)
    section.page_height = Mm(297)
    for naam, maat in (("Normal", 11), *((f"Heading {n}", m) for n, m in KOP.items())):
        style = doc.styles[naam]
        letter = LETTERS[stijl["lettertype"]][2] if stijl["kop"] != "geen" else "DejaVu Sans"
        style.font.name = letter
        style.font.size = Pt(maat)
        style.paragraph_format.space_after = Pt(4)
        if naam != "Normal":
            style.font.color.rgb = RGBColor.from_string(stijl["hoofd"][1:].upper())
            fonts = style.element.rPr.rFonts
            for attr in [a for a in fonts.attrib if a.endswith("Theme")]:
                del fonts.attrib[attr]
            fonts.set(qn("w:hAnsi"), letter)
    if stijl["kop"] != "geen":
        kop_docx(doc, stijl)
    numbering = doc.part.numbering_part.element
    nummers = {}
    for blok in inhoud:
        lijst = blok["lijst"]
        if blok["kop"]:
            vorm = f"Heading {blok['kop']}"
        elif lijst:
            basis = "List Continue" if not blok["eerste"] else \
                "List Number" if lijst["soort"] == "orderedList" else "List Bullet"
            vorm = basis + ("" if lijst["diepte"] == 1 else f" {lijst['diepte']}")
        else:
            vorm = "Normal"
        para = doc.add_paragraph(style=vorm)
        if lijst and blok["eerste"]:
            # Every list its own w:num that restarts; otherwise Word counts on from the last one.
            if lijst["nr"] not in nummers:
                basisnum = doc.styles[vorm].element.pPr.numPr.numId.val
                abstract = next(n for n in numbering.num_lst if n.numId == basisnum).abstractNumId.val
                num = numbering.add_num(abstract)
                start = OxmlElement("w:lvlOverride")
                start.set(qn("w:ilvl"), "0")
                een = OxmlElement("w:startOverride")
                een.set(qn("w:val"), str(lijst["start"]))
                start.append(een)
                num.append(start)
                nummers[lijst["nr"]] = num.numId
            para._p.get_or_add_pPr().get_or_add_numPr().get_or_add_numId().val = nummers[lijst["nr"]]
        for s, marks in blok["runs"]:
            run = para.add_run()
            if s == "\n":
                run.add_break()
                continue
            run.text = s
            for m in marks:
                setattr(run, m, True)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def kop_pdf(canvas, stijl):
    breed, hoog = A4
    letter, maat = stijl["lettertype"] + "-B", 17
    naam, maat_logo = stijl["gemeente"], 46
    tekstbreed = pdfmetrics.stringWidth(naam, letter, maat)
    y = hoog - 88
    x = {"rechts": breed - 72 - maat_logo, "midden": (breed - maat_logo) / 2}.get(stijl["kop"], 72)
    if stijl["kop"] == "balk":
        y = hoog - 74
        canvas.setFillColor(stijl["hoofd"])
        canvas.rect(0, hoog - 90, breed, 90, stroke=0, fill=1)
        canvas.setFillColor(stijl["accent"])
        canvas.rect(0, hoog - 95, breed, 5, stroke=0, fill=1)
    for v in stijl["logo"]:
        s = maat_logo / 48
        canvas.setFillColor(kleur(stijl, v["kleur"]))
        if v["vorm"] == "cirkel":
            canvas.circle(x + v["x"]*s, y + (48-v["y"])*s, v["r"]*s, stroke=0, fill=1)
        else:
            pad = canvas.beginPath()
            for i, (px, py) in enumerate(v["punten"]):
                (pad.lineTo if i else pad.moveTo)(x + px*s, y + (48-py)*s)
            pad.close()
            canvas.drawPath(pad, stroke=0, fill=1)
    canvas.setFillColor("#ffffff" if stijl["kop"] == "balk" else stijl["hoofd"])
    canvas.setFont(letter, maat)
    if stijl["kop"] == "midden":
        canvas.drawString((breed - tekstbreed) / 2, y - 22, naam)
    elif stijl["kop"] == "rechts":
        canvas.drawString(x - 12 - tekstbreed, y + 17, naam)
    else:
        canvas.drawString(x + maat_logo + 12, y + 17, naam)


def schrijf_pdf(inhoud, huisstijl=BASIS):
    letter = huisstijl["lettertype"]

    def opmaak(blok):
        uit = []
        for s, marks in blok["runs"]:
            stuk = escape(s).replace("\n", "<br/>")
            for m in marks:
                stuk = f"<{MARKS[m]}>{stuk}</{MARKS[m]}>"
            uit.append(stuk)
        maat = KOP.get(blok["kop"], 11)
        stijl = ParagraphStyle("tekst", fontName=letter+"-B" if blok["kop"] > 1 else letter, fontSize=maat,
                               textColor=huisstijl["hoofd"] if blok["kop"] else "#1a2734", leading=maat * 1.45,
                               spaceBefore=6 if blok["kop"] > 1 else 0, spaceAfter=3 if blok["lijst"] else 5,
                               keepWithNext=bool(blok["kop"]))
        return Paragraph("".join(uit), stijl) if "".join(s for s, _ in blok["runs"]).strip() else Spacer(1, 10)

    def lijst(start):
        """Nest the flat blocks again: from start on, everything in or below this list."""
        deze, items, i = inhoud[start]["lijst"], [], start
        while i < len(inhoud) and inhoud[i]["lijst"]:
            hier = inhoud[i]["lijst"]
            if hier["nr"] == deze["nr"]:
                if inhoud[i]["eerste"]:
                    items.append([])
                items[-1].append(opmaak(inhoud[i]))
                i += 1
            elif hier["diepte"] > deze["diepte"]:
                kind, i = lijst(i)
                items[-1].append(kind)
            else:
                break
        geordend = deze["soort"] == "orderedList"
        return ListFlowable([ListItem(x) for x in items], bulletType="1" if geordend else "bullet",
                            bulletFormat="%s." if geordend else None, start=deze["start"] if geordend else "•",
                            bulletFontName=letter, bulletFontSize=11, leftIndent=20, spaceAfter=4), i

    flow, i = [], 0
    while i < len(inhoud):
        if inhoud[i]["lijst"]:
            stuk, i = lijst(i)
        else:
            stuk, i = opmaak(inhoud[i]), i + 1
        flow.append(stuk)

    def footer(canvas, _doc):
        if huisstijl["kop"] != "geen":
            canvas.setStrokeColor(huisstijl["accent"])
            canvas.line(72, 64, A4[0]-72, 64)
            canvas.setFillColor(huisstijl["hoofd"])
            canvas.setFont(letter, 8)
            canvas.drawString(72, 52, huisstijl["contact"])
            canvas.setFillColor("#1a2734")
        canvas.setFont(letter, 9)
        canvas.drawString(72, 38, WATERMERK)
        canvas.drawRightString(A4[0]-72, 38, str(canvas.getPageNumber()))

    def eerste(canvas, doc):
        if huisstijl["kop"] != "geen":
            kop_pdf(canvas, huisstijl)
        footer(canvas, doc)
    if huisstijl["kop"] != "geen":
        # Room for the letterhead, on the first page only.
        flow.insert(0, NextPageTemplate("Later"))
    titel = next(("".join(s for s, _ in b["runs"]) for b in inhoud if b["kop"]), "Brief")
    buf = io.BytesIO()
    doc = BaseDocTemplate(buf, pagesize=A4, title=titel)
    boven = {"geen": 0, "midden": 62}.get(huisstijl["kop"], 44)
    doc.addPageTemplates([
        PageTemplate("Eerste", Frame(72, 72, doc.width, doc.height - boven, 0, 6, 0, 6), onPage=eerste),
        PageTemplate("Later", Frame(72, 72, doc.width, doc.height, 0, 6, 0, 6), onPage=footer)])
    doc.build(flow)
    return buf.getvalue()


def render(data):
    if "docx" in data:
        inhoud = lees(base64.b64decode(data["docx"], validate=True))
    elif "inhoud" in data:
        inhoud = data["inhoud"]
    else:
        inhoud = invitation(data)
    stijl = data.get("huisstijl", BASIS)
    plat = blokken(inhoud, data.get("waarden", {}), stijl)
    return {"docx": base64.b64encode(schrijf_docx(plat, stijl)).decode(),
            "pdf": base64.b64encode(schrijf_pdf(plat, stijl)).decode(), "inhoud": inhoud}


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
    HTTPServer((sys.argv[1] if len(sys.argv) > 1 else "127.0.0.1", int(os.environ.get("RENDERER_PORT", "8211"))), Handler).serve_forever()
