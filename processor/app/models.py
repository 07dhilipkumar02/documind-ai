from typing import Literal

from pydantic import BaseModel

PageUnit = Literal["page", "slide", "section"]


class PageText(BaseModel):
    number: int  # 1-based
    text: str
    ocr: bool = False


class ExtractionResult(BaseModel):
    page_count: int
    page_unit: PageUnit
    used_ocr: bool
    pages: list[PageText]
    title: str | None = None
    author: str | None = None
    warnings: list[str] = []


class ExtractionError(Exception):
    """The file is unreadable (corrupt, encrypted, ...). Retrying won't help."""
