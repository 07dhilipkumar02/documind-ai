import io
import zipfile

from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

from app.extractors.common import clean_text
from app.models import ExtractionError, ExtractionResult, PageText


def _shape_texts(shapes) -> list[str]:
    out: list[str] = []
    # Reading order: top-to-bottom, then left-to-right
    ordered = sorted(shapes, key=lambda s: ((s.top or 0), (s.left or 0)))
    for shape in ordered:
        if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
            out.extend(_shape_texts(shape.shapes))
        elif getattr(shape, "has_table", False) and shape.has_table:
            for row in shape.table.rows:
                cells = [c.text.strip() for c in row.cells if c.text.strip()]
                if cells:
                    out.append(" | ".join(cells))
        elif getattr(shape, "has_text_frame", False) and shape.has_text_frame:
            text = shape.text_frame.text
            if text.strip():
                out.append(text)
    return out


def extract_pptx(data: bytes) -> ExtractionResult:
    try:
        prs = Presentation(io.BytesIO(data))
    except (zipfile.BadZipFile, KeyError, ValueError) as e:
        raise ExtractionError("This PowerPoint file is damaged or isn't a valid .pptx presentation.") from e

    pages: list[PageText] = []
    for i, slide in enumerate(prs.slides, start=1):
        parts = _shape_texts(slide.shapes)
        if slide.has_notes_slide:
            notes = slide.notes_slide.notes_text_frame.text if slide.notes_slide.notes_text_frame else ""
            if notes.strip():
                parts.append(f"Speaker notes: {notes}")
        pages.append(PageText(number=i, text=clean_text("\n".join(parts))))

    props = prs.core_properties
    return ExtractionResult(
        page_count=len(pages),
        page_unit="slide",
        used_ocr=False,
        pages=pages or [PageText(number=1, text="")],
        title=props.title or None,
        author=props.author or None,
    )
