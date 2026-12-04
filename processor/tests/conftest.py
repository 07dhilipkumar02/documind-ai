"""Builders for real documents, created in memory so tests need no fixture files."""
import io

import fitz
import pytest
from docx import Document
from docx.enum.text import WD_BREAK
from pptx import Presentation


def make_pdf(pages: list[str], password: str | None = None) -> bytes:
    doc = fitz.open()
    for text in pages:
        page = doc.new_page()
        page.insert_text((72, 72), text, fontsize=12)
    opts = {"encryption": fitz.PDF_ENCRYPT_AES_256, "user_pw": password, "owner_pw": password} if password else {}
    return doc.tobytes(**opts)


def make_scanned_pdf(text: str) -> bytes:
    """A PDF whose only page is an image of text (no text layer), like a scan."""
    src = fitz.open()
    page = src.new_page()
    page.insert_text((72, 120), text, fontsize=28)
    pix = page.get_pixmap(dpi=200)
    out = fitz.open()
    img_page = out.new_page(width=page.rect.width, height=page.rect.height)
    img_page.insert_image(img_page.rect, stream=pix.tobytes("png"))
    return out.tobytes()


def make_docx(with_page_break: bool = True) -> bytes:
    doc = Document()
    doc.add_heading("Leave Policy", level=1)
    doc.add_paragraph("Employees get 20 days of annual leave.")
    if with_page_break:
        doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
    doc.add_paragraph("Sick leave is 10 days.")
    table = doc.add_table(rows=2, cols=2)
    table.cell(0, 0).text, table.cell(0, 1).text = "Type", "Days"
    table.cell(1, 0).text, table.cell(1, 1).text = "Parental", "112"
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def make_pptx() -> bytes:
    prs = Presentation()
    for title, body, notes in [
        ("Roadmap 2027", "Launch AI search in Q1", "Emphasize the timeline"),
        ("Budget", "Hiring plan: 4 engineers", ""),
    ]:
        slide = prs.slides.add_slide(prs.slide_layouts[1])
        slide.shapes.title.text = title
        slide.placeholders[1].text = body
        if notes:
            slide.notes_slide.notes_text_frame.text = notes
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


@pytest.fixture
def client():
    from fastapi.testclient import TestClient

    from app.main import app

    return TestClient(app)
