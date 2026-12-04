import logging

import fitz  # PyMuPDF
import pytesseract
from PIL import Image

from app.config import settings
from app.extractors.common import clean_text
from app.models import ExtractionError, ExtractionResult, PageText

log = logging.getLogger(__name__)


def _ocr_page(page: fitz.Page) -> str:
    pix = page.get_pixmap(dpi=settings.ocr_dpi, alpha=False)
    img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    return pytesseract.image_to_string(img, lang=settings.ocr_lang)


def extract_pdf(data: bytes) -> ExtractionResult:
    try:
        doc = fitz.open(stream=data, filetype="pdf")
    except Exception as e:  # noqa: BLE001 - PyMuPDF raises several types for corrupt files
        raise ExtractionError("This PDF is damaged or not a valid PDF file.") from e

    with doc:
        if doc.needs_pass:
            raise ExtractionError("This PDF is password-protected. Remove the password and upload it again.")

        pages: list[PageText] = []
        warnings: list[str] = []
        ocr_done = 0
        ocr_skipped = 0

        for page in doc:
            text = clean_text(page.get_text("text", sort=True))
            used_ocr = False

            # Little or no text layer → probably a scanned image page
            if len(text) < settings.ocr_min_chars:
                if ocr_done < settings.ocr_max_pages:
                    try:
                        ocr_text = clean_text(_ocr_page(page))
                        ocr_done += 1
                        if len(ocr_text) > len(text):
                            text, used_ocr = ocr_text, True
                    except pytesseract.TesseractNotFoundError as e:
                        raise RuntimeError("Tesseract OCR is not installed in the processor.") from e
                    except Exception:  # noqa: BLE001 - one bad page shouldn't fail the document
                        log.exception("OCR failed on page %s", page.number + 1)
                        warnings.append(f"OCR failed on page {page.number + 1}.")
                else:
                    ocr_skipped += 1

            pages.append(PageText(number=page.number + 1, text=text, ocr=used_ocr))

        if ocr_skipped:
            warnings.append(
                f"{ocr_skipped} scanned page(s) were not OCR'd (limit {settings.ocr_max_pages} pages per document)."
            )

        meta = doc.metadata or {}
        return ExtractionResult(
            page_count=len(pages),
            page_unit="page",
            used_ocr=any(p.ocr for p in pages),
            pages=pages,
            title=(meta.get("title") or None),
            author=(meta.get("author") or None),
            warnings=warnings,
        )
