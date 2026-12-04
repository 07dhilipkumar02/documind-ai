import pytest

from app.extractors.common import clean_text
from app.extractors.docx import extract_docx
from app.extractors.pdf import extract_pdf
from app.extractors.pptx import extract_pptx
from app.extractors.txt import decode, extract_txt
from app.models import ExtractionError

from .conftest import make_docx, make_pdf, make_pptx, make_scanned_pdf


class TestPdf:
    def test_extracts_text_per_page(self):
        result = extract_pdf(make_pdf(["Annual leave is 20 days per year.", "Sick leave is 10 days per year."]))
        assert result.page_count == 2
        assert result.page_unit == "page"
        assert not result.used_ocr
        assert "20 days" in result.pages[0].text
        assert result.pages[1].number == 2 and "Sick leave" in result.pages[1].text

    def test_ocrs_scanned_pages(self):
        result = extract_pdf(make_scanned_pdf("Invoice total 4250 EUR"))
        assert result.used_ocr and result.pages[0].ocr
        text = result.pages[0].text.lower()
        assert "invoice" in text and "4250" in text

    def test_rejects_password_protected(self):
        with pytest.raises(ExtractionError, match="password"):
            extract_pdf(make_pdf(["secret"], password="pw123"))

    def test_rejects_corrupt_files(self):
        with pytest.raises(ExtractionError, match="damaged"):
            extract_pdf(b"%PDF-1.7 this is not really a pdf")


class TestDocx:
    def test_keeps_page_breaks_headings_and_tables(self):
        result = extract_docx(make_docx())
        assert result.page_count == 2
        first, second = result.pages[0].text, result.pages[1].text
        assert "## Leave Policy" in first and "20 days" in first
        assert "Sick leave" in second
        assert "Parental" in second and "112" in second

    def test_rejects_corrupt_files(self):
        with pytest.raises(ExtractionError):
            extract_docx(b"PK\x03\x04 broken zip")


class TestPptx:
    def test_one_page_per_slide_with_speaker_notes(self):
        result = extract_pptx(make_pptx())
        assert result.page_unit == "slide"
        assert result.page_count == 2
        assert "Roadmap 2027" in result.pages[0].text
        assert "Emphasize the timeline" in result.pages[0].text
        assert "4 engineers" in result.pages[1].text


class TestTxt:
    @pytest.mark.parametrize(
        "data",
        [
            "Résumé – naïve café".encode("utf-8"),
            "\ufeffRésumé – naïve café".encode("utf-8"),  # BOM
            "Résumé – naïve café".encode("utf-16"),
            "Résumé – naïve café".encode("cp1252"),
        ],
    )
    def test_detects_common_encodings(self, data):
        assert decode(data) == "Résumé – naïve café"

    def test_splits_long_text_into_sections(self):
        text = "\n\n".join(f"Paragraph {i}. " + "word " * 120 for i in range(30))
        result = extract_txt(text.encode())
        assert result.page_unit == "section"
        assert result.page_count > 1
        assert all(len(p.text) <= 4000 for p in result.pages)
        assert "Paragraph 0." in result.pages[0].text and "Paragraph 29." in result.pages[-1].text

    def test_short_text_is_one_page(self):
        result = extract_txt(b"Just a note.")
        assert result.page_count == 1 and result.page_unit == "page"


def test_clean_text_removes_nul_bytes_and_excess_blank_lines():
    cleaned = clean_text("a\x00b\n\n\n\n\nc  ")
    assert "\x00" not in cleaned
    assert "\n\n\n" not in cleaned
