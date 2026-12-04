import logging
import time
from typing import Literal

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.config import settings
from app.extractors.docx import extract_docx
from app.extractors.pdf import extract_pdf
from app.extractors.pptx import extract_pptx
from app.extractors.txt import extract_txt
from app.models import ExtractionError, ExtractionResult

log = logging.getLogger(__name__)
router = APIRouter()

EXTRACTORS = {"PDF": extract_pdf, "DOCX": extract_docx, "PPTX": extract_pptx, "TXT": extract_txt}


# Sync handler on purpose: FastAPI runs it in a worker thread, so CPU-heavy OCR
# doesn't block the event loop (and /health stays responsive).
@router.post("", response_model=ExtractionResult)
def extract(
    file: UploadFile = File(...),
    type: Literal["PDF", "DOCX", "PPTX", "TXT"] = Form(...),
) -> ExtractionResult:
    data = file.file.read(settings.max_upload_mb * 1024 * 1024 + 1)
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"File exceeds {settings.max_upload_mb} MB")
    if not data:
        raise HTTPException(422, "The file is empty.")

    started = time.perf_counter()
    try:
        result = EXTRACTORS[type](data)
    except ExtractionError as e:
        # 422 = the file itself is the problem; the caller should not retry
        raise HTTPException(422, str(e)) from e

    chars = sum(len(p.text) for p in result.pages)
    if chars == 0:
        result.warnings.append("No text could be extracted from this document.")
    log.info(
        "extracted %s (%s): %d %ss, %d chars, ocr=%s in %.2fs",
        file.filename, type, result.page_count, result.page_unit, chars, result.used_ocr,
        time.perf_counter() - started,
    )
    return result
