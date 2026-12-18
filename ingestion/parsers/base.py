from __future__ import annotations

import html
import re

HTML_TAG_RE = re.compile(r"<[^>]+>")
WHITESPACE_RE = re.compile(r"\s+")
GRAD_YEAR_RE = re.compile(r"\b(202[4-9]|203[0-5])\b")
CGPA_RE = re.compile(r"(?:cgpa|gpa)\s*(?:>=|≥|of|above|min(?:imum)?|:)?\s*(\d(?:\.\d{1,2})?)", re.IGNORECASE)

KNOWN_BRANCH_TOKENS: dict[str, str] = {
    "cse": "CSE",
    "computer science": "CSE",
    "cs": "CSE",
    "it": "IT",
    "information technology": "IT",
    "ece": "ECE",
    "electronics": "ECE",
    "eee": "EEE",
    "aiml": "AIML",
    "ai/ml": "AIML",
    "data science": "DS",
    "all branches": "ALL",
}


def strip_html_tags(raw_html: str) -> str:
    """Convert raw HTML snippet into clean single-spaced plain text."""
    unescaped = html.unescape(raw_html)
    without_tags = HTML_TAG_RE.sub(" ", unescaped)
    return WHITESPACE_RE.sub(" ", without_tags).strip()


def extract_grad_years(text: str) -> list[int]:
    """Extract sorted unique graduation batch years (e.g., 2026, 2027)."""
    years = {int(match.group(1)) for match in GRAD_YEAR_RE.finditer(text)}
    return sorted(years)


def extract_min_cgpa(text: str) -> float | None:
    """Extract a 10-point CGPA cutoff when mentioned in eligibility text."""
    match = CGPA_RE.search(text)
    if not match:
        return None
    value = float(match.group(1))
    if 0.0 < value <= 10.0:
        return round(value, 2)
    return None


def extract_branches(text: str) -> list[str]:
    """Normalize common Indian engineering branch tokens from eligibility text."""
    lowered = text.lower()
    found: list[str] = []
    for token, normalized in KNOWN_BRANCH_TOKENS.items():
        if re.search(rf"\b{re.escape(token)}\b", lowered) and normalized not in found:
            found.append(normalized)
    return found
