"""Minimal PDF writer for printable family updates. No ads, logos, or donation prompts."""
from __future__ import annotations

import unicodedata
from typing import List

LINES_PER_PAGE = 48


def render(title: str | None, body: str | None) -> bytes:
    lines = wrap(_safe(title), 86)
    lines.append("")
    lines.extend(wrap(_safe(body), 86))
    lines.append("")
    lines.append("Private family update. Not medical advice. No advertising.")

    pages = paginate(lines)
    pdf = "%PDF-1.4\n"
    offsets: List[int] = []

    offsets.append(len(pdf.encode("latin-1")))
    pdf += "1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n"

    first_page_object = 3
    kids = " ".join(f"{first_page_object + (i * 2)} 0 R" for i in range(len(pages)))
    offsets.append(len(pdf.encode("latin-1")))
    pdf += f"2 0 obj<< /Type /Pages /Kids [{kids}] /Count {len(pages)} >>endobj\n"

    font_object = first_page_object + (len(pages) * 2)
    for i, page_lines in enumerate(pages):
        page_object = first_page_object + (i * 2)
        content_object = page_object + 1
        content = _page_content(page_lines)
        stream = content.encode("latin-1")

        offsets.append(len(pdf.encode("latin-1")))
        pdf += (
            f"{page_object} 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Contents {content_object} 0 R /Resources << /Font << /F1 {font_object} 0 R >> >> >>endobj\n"
        )
        offsets.append(len(pdf.encode("latin-1")))
        pdf += f"{content_object} 0 obj<< /Length {len(stream)} >>stream\n"
        pdf += content
        pdf += "endstream\nendobj\n"

    offsets.append(len(pdf.encode("latin-1")))
    pdf += f"{font_object} 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj\n"
    xref = len(pdf.encode("latin-1"))
    pdf += f"xref\n0 {font_object + 1}\n"
    pdf += "0000000000 65535 f \n"
    for offset in offsets:
        pdf += f"{offset:010d} 00000 n \n"
    pdf += f"trailer<< /Size {font_object + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n"
    return pdf.encode("latin-1")


def paginate(lines: List[str]) -> List[List[str]]:
    pages = [lines[i : i + LINES_PER_PAGE] for i in range(0, len(lines), LINES_PER_PAGE)]
    return pages or [[""]]


def wrap(text: str, width: int) -> List[str]:
    lines: List[str] = []
    for paragraph in text.replace("\r", "").split("\n"):
        if paragraph == "":
            lines.append("")
            continue
        remaining = paragraph
        while len(remaining) > width:
            break_at = remaining.rfind(" ", 0, width)
            if break_at <= 0:
                break_at = width
            lines.append(remaining[:break_at].strip())
            remaining = remaining[break_at:].strip()
        lines.append(remaining)
    return lines


def _page_content(lines: List[str]) -> str:
    content = "BT\n/F1 12 Tf\n50 740 Td\n14 TL\n"
    for line in lines:
        content += f"({_escape(line)}) '\n"
    content += "ET\n"
    return content


def _escape(value: str) -> str:
    return "".join(_escape_char(char) for char in value)


def _escape_char(char: str, depth: int = 0) -> str:
    if char in "()\\":
        return "\\" + char
    if ord(char) < 32:
        return "?"
    try:
        char.encode("latin-1")
        return char
    except UnicodeEncodeError:
        if depth >= 4:
            return "?"
        fallback = "".join(
            part
            for part in unicodedata.normalize("NFKD", char)
            if not unicodedata.combining(part)
        )
        if not fallback or fallback == char:
            return "?"
        # Escape the folded text too. Compatibility punctuation such as
        # fullwidth parentheses becomes (, ), or \ and must stay inside the PDF string.
        return "".join(_escape_char(part, depth + 1) for part in fallback)


def _safe(value: str | None) -> str:
    return "" if value is None else value
