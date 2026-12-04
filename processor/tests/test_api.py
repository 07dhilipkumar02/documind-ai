from .conftest import make_docx, make_pdf


def test_health_reports_tesseract(client):
    body = client.get("/health").json()
    assert body["status"] == "ok"
    assert body["ocr"]["available"] and body["ocr"]["tesseract"]


def test_extracts_an_uploaded_pdf(client):
    res = client.post("/extract", files={"file": ("a.pdf", make_pdf(["Hello PDF world"]))}, data={"type": "PDF"})
    assert res.status_code == 200
    assert res.json()["pages"][0]["text"].startswith("Hello PDF world")


def test_extracts_an_uploaded_docx(client):
    res = client.post("/extract", files={"file": ("a.docx", make_docx())}, data={"type": "DOCX"})
    assert res.status_code == 200 and res.json()["page_count"] == 2


def test_corrupt_file_is_422_so_the_caller_does_not_retry(client):
    res = client.post("/extract", files={"file": ("a.pdf", b"%PDF-garbage")}, data={"type": "PDF"})
    assert res.status_code == 422
    assert "damaged" in res.json()["detail"]


def test_empty_file_is_422(client):
    res = client.post("/extract", files={"file": ("a.txt", b"")}, data={"type": "TXT"})
    assert res.status_code == 422


def test_unknown_type_is_rejected(client):
    res = client.post("/extract", files={"file": ("a.xyz", b"data")}, data={"type": "XLSX"})
    assert res.status_code == 422


def test_document_without_text_gets_a_warning(client):
    res = client.post("/extract", files={"file": ("blank.pdf", make_pdf([""]))}, data={"type": "PDF"})
    assert res.status_code == 200
    assert any("No text" in w for w in res.json()["warnings"])
