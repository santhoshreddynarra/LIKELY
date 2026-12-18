from __future__ import annotations

import io
from pathlib import Path
import zipfile

import docx
import pdfplumber

from ingestion.resume_parser.parser import parse_resume_text, sanitize_untrusted_text
from ingestion.resume_parser.schema import ResumeParseResult, StructuredResumeData

PDF_MAGIC = b"%PDF-"
ZIP_MAGIC = b"PK\x03\x04"


def _detect_format(file_name: str, mime_type: str | None) -> str | None:
    ext = Path(file_name).suffix.lower()
    if ext == ".pdf":
        return "pdf"
    if ext == ".docx":
        return "docx"
    if ext:
        return None
    if mime_type == "application/pdf":
        return "pdf"
    if (
        mime_type
        == "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ):
        return "docx"
    return None


def _extract_pdf_text(raw_bytes: bytes) -> tuple[str, int, int]:
    if PDF_MAGIC not in raw_bytes[:1024]:
        raise ValueError("Invalid PDF header signature")

    pages_text: list[str] = []
    image_count = 0

    with pdfplumber.open(io.BytesIO(raw_bytes)) as pdf:
        page_count = len(pdf.pages)
        if page_count == 0:
            raise ValueError("PDF contains zero pages")
        for page in pdf.pages:
            image_count += len(page.images)
            text = page.extract_text() or ""
            if text.strip():
                pages_text.append(text)

    return "\n".join(pages_text), page_count, image_count


def _extract_docx_text(raw_bytes: bytes) -> str:
    if not raw_bytes.startswith(ZIP_MAGIC) or not zipfile.is_zipfile(
        io.BytesIO(raw_bytes)
    ):
        raise ValueError("Invalid DOCX archive signature")

    document = docx.Document(io.BytesIO(raw_bytes))
    parts: list[str] = []

    for paragraph in document.paragraphs:
        if paragraph.text and paragraph.text.strip():
            parts.append(paragraph.text.strip())

    for table in document.tables:
        for row in table.rows:
            row_cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if row_cells:
                parts.append(" | ".join(row_cells))

    return "\n".join(parts)


def extract_resume_text(
    raw_bytes: bytes,
    *,
    file_name: str,
    mime_type: str | None = None,
) -> ResumeParseResult:
    """Validate binary file and extract raw text, reporting scanned/malformed/unsupported files."""
    if not raw_bytes:
        return ResumeParseResult(
            status="MALFORMED",
            errorMessage="Uploaded file is empty (0 bytes).",
        )

    fmt = _detect_format(file_name, mime_type)
    if fmt is None:
        ext = Path(file_name).suffix or "(no extension)"
        return ResumeParseResult(
            status="UNSUPPORTED_FORMAT",
            errorMessage=(
                f"Unsupported file format '{ext}'. Only PDF (.pdf) and Word (.docx) "
                "resumes are supported."
            ),
        )

    if fmt == "pdf":
        try:
            raw_text, page_count, _image_count = _extract_pdf_text(raw_bytes)
        except Exception as exc:
            return ResumeParseResult(
                status="MALFORMED",
                errorMessage=f"Malformed or unreadable PDF document: {exc}",
            )

        sanitized = sanitize_untrusted_text(raw_text)
        alnum_count = sum(1 for ch in sanitized if ch.isalnum())
        if page_count > 0 and alnum_count < 30:
            return ResumeParseResult(
                status="SCANNED_PDF",
                extractedText=sanitized,
                structuredData=StructuredResumeData(
                    warnings=[
                        "This PDF appears to be scanned or image-only with no selectable text layer. "
                        "Upload a text-based PDF/DOCX or enter your details manually."
                    ]
                ),
                errorMessage=(
                    "Scanned PDF detected: no selectable text layer found."
                ),
            )

        return ResumeParseResult(status="COMPLETED", extractedText=sanitized)

    # fmt == "docx"
    try:
        raw_text = _extract_docx_text(raw_bytes)
    except Exception as exc:
        return ResumeParseResult(
            status="MALFORMED",
            errorMessage=f"Malformed or unreadable DOCX document: {exc}",
        )

    sanitized = sanitize_untrusted_text(raw_text)
    alnum_count = sum(1 for ch in sanitized if ch.isalnum())
    if alnum_count < 10:
        return ResumeParseResult(
            status="NEEDS_REVIEW",
            extractedText=sanitized,
            structuredData=StructuredResumeData(
                warnings=["Very little readable text was found inside this DOCX file."]
            ),
        )

    return ResumeParseResult(status="COMPLETED", extractedText=sanitized)


def parse_resume_bytes(
    raw_bytes: bytes,
    *,
    file_name: str,
    mime_type: str | None = None,
) -> ResumeParseResult:
    """Full pipeline: validate format, extract text, and produce structured JSON."""
    extraction = extract_resume_text(
        raw_bytes,
        file_name=file_name,
        mime_type=mime_type,
    )
    if extraction.status in ("UNSUPPORTED_FORMAT", "MALFORMED", "SCANNED_PDF"):
        return extraction

    structured = parse_resume_text(extraction.extractedText)
    final_status = (
        "NEEDS_REVIEW"
        if (
            extraction.status == "NEEDS_REVIEW"
            or (
                not structured.education
                and not structured.skills
                and not structured.experience
                and not structured.projects
            )
        )
        else "COMPLETED"
    )

    return ResumeParseResult(
        status=final_status,
        extractedText=extraction.extractedText,
        structuredData=structured,
    )
