import re

from app.models import PageText

_MULTI_SPACE = re.compile(r"[ \t ]+")
_MULTI_NEWLINE = re.compile(r"\n{3,}")


def clean_text(text: str) -> str:
    """Normalise whitespace and drop characters Postgres can't store (NUL)."""
    text = text.replace("\x00", "").replace("\r\n", "\n").replace("\r", "\n")
    text = "\n".join(_MULTI_SPACE.sub(" ", line).strip() for line in text.split("\n"))
    return _MULTI_NEWLINE.sub("\n\n", text).strip()


def split_sections(text: str, target_chars: int) -> list[PageText]:
    """Split long un-paginated text into ~target_chars sections on paragraph/line boundaries."""
    text = clean_text(text)
    if not text:
        return []
    sections: list[str] = []
    current: list[str] = []
    size = 0
    for para in text.split("\n"):
        if size + len(para) > target_chars and current:
            sections.append("\n".join(current).strip())
            current, size = [], 0
        # A single gigantic line (e.g. minified text) is hard-wrapped
        while len(para) > target_chars:
            sections.append(para[:target_chars])
            para = para[target_chars:]
        current.append(para)
        size += len(para) + 1
    if current and "\n".join(current).strip():
        sections.append("\n".join(current).strip())
    return [PageText(number=i + 1, text=s) for i, s in enumerate(sections)]
