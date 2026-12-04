import logging

import pytesseract
from fastapi import FastAPI

from app.config import settings
from app.routers import extract

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

if settings.tesseract_cmd:
    pytesseract.pytesseract.tesseract_cmd = settings.tesseract_cmd

app = FastAPI(title="DocuMind Processor", version="0.2.0")
app.include_router(extract.router, prefix="/extract", tags=["extract"])


@app.get("/health")
def health() -> dict:
    try:
        tesseract = str(pytesseract.get_tesseract_version())
    except Exception:  # noqa: BLE001
        tesseract = None
    return {
        "status": "ok",
        "service": "documind-processor",
        "ocr": {"available": tesseract is not None, "tesseract": tesseract, "lang": settings.ocr_lang},
    }
