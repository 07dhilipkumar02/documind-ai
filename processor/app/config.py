from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    ocr_lang: str = "eng"
    ocr_dpi: int = 300
    # Pages with less extractable text than this are treated as scanned and OCR'd
    ocr_min_chars: int = 25
    # Safety cap: OCR is ~1–3 s/page; beyond this, remaining scanned pages are skipped
    ocr_max_pages: int = 150
    tesseract_cmd: str | None = None  # e.g. C:\Program Files\Tesseract-OCR\tesseract.exe
    # TXT / un-paginated DOCX are split into sections of roughly this many characters
    section_chars: int = 3000
    max_upload_mb: int = 50


settings = Settings()
