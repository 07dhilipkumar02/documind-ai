from app.config import settings
from app.extractors.common import split_sections
from app.models import ExtractionResult, PageText


def decode(data: bytes) -> str:
    # utf-8-sig strips a BOM; cp1252 covers most legacy Windows text; latin-1 never fails
    for encoding in ("utf-8-sig", "utf-16") if data[:2] in (b"\xff\xfe", b"\xfe\xff") else ("utf-8-sig",):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            pass
    for encoding in ("cp1252", "latin-1"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            pass
    return data.decode("utf-8", errors="replace")


def extract_txt(data: bytes) -> ExtractionResult:
    pages = split_sections(decode(data), settings.section_chars) or [PageText(number=1, text="")]
    return ExtractionResult(
        page_count=len(pages),
        page_unit="section" if len(pages) > 1 else "page",
        used_ocr=False,
        pages=pages,
    )
