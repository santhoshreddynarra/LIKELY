from __future__ import annotations

from dataclasses import dataclass
import re

from ingestion.parsers.base import (
    extract_branches,
    extract_grad_years,
    extract_min_cgpa,
    strip_html_tags,
)
from ingestion.sources.base import RawOpportunity

INR_RANGE_RE = re.compile(
    r"(?:₹|rs\.?|inr)\s*([\d,]+)(?:\s*[-–to]+\s*(?:₹|rs\.?|inr)?\s*([\d,]+))?",
    re.IGNORECASE,
)
LPA_RANGE_RE = re.compile(
    r"(\d+(?:\.\d+)?)(?:\s*[-–to]+\s*(\d+(?:\.\d+)?))?\s*(?:lpa|lakhs?)",
    re.IGNORECASE,
)


@dataclass(slots=True)
class NormalizedOpportunity:
    """Canonical opportunity shape aligned with Likely's PostgreSQL Job model."""

    external_id: str
    source_slug: str
    slug: str
    title: str
    company_name: str
    opportunity_type: str
    work_mode: str
    location: str
    is_india_remote: bool
    stipend_min: int | None
    stipend_max: int | None
    ctc_min_lpa: float | None
    ctc_max_lpa: float | None
    min_cgpa: float | None
    eligible_branches: list[str]
    eligible_grad_years: list[int]
    skills: list[str]
    description: str
    apply_url: str
    canonical_url: str


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return cleaned[:90]


def _infer_opportunity_type(title: str, description: str) -> str:
    combined = f"{title} {description}".lower()
    if any(word in combined for word in ("intern", "internship", "trainee")):
        return "INTERNSHIP"
    return "FRESHER_JOB"


def _infer_work_mode(location: str, description: str) -> tuple[str, bool]:
    combined = f"{location} {description}".lower()
    if "remote" in combined:
        return "REMOTE", True
    if "hybrid" in combined:
        return "HYBRID", False
    return "ONSITE", False


def _parse_compensation(
    opportunity_type: str, compensation_text: str | None
) -> tuple[int | None, int | None, float | None, float | None]:
    if not compensation_text:
        return None, None, None, None

    if opportunity_type == "INTERNSHIP":
        amounts: list[int] = []
        for match in INR_RANGE_RE.finditer(compensation_text):
            amounts.append(int(match.group(1).replace(",", "")))
            if match.group(2):
                amounts.append(int(match.group(2).replace(",", "")))
        if amounts:
            return min(amounts), max(amounts), None, None

    lpas: list[float] = []
    for match in LPA_RANGE_RE.finditer(compensation_text):
        lpas.append(float(match.group(1)))
        if match.group(2):
            lpas.append(float(match.group(2)))
    if lpas:
        return None, None, min(lpas), max(lpas)

    return None, None, None, None


def normalize_opportunity(raw: RawOpportunity) -> NormalizedOpportunity:
    """Normalize a raw scraped opportunity into Likely's canonical schema."""
    clean_title = strip_html_tags(raw.title)
    clean_company = strip_html_tags(raw.company_name)
    clean_description = strip_html_tags(raw.description)
    eligibility_source = f"{raw.eligibility_text or ''} {clean_description}"

    opportunity_type = _infer_opportunity_type(clean_title, clean_description)
    work_mode, is_india_remote = _infer_work_mode(raw.location, clean_description)
    stipend_min, stipend_max, ctc_min_lpa, ctc_max_lpa = _parse_compensation(
        opportunity_type, raw.compensation_text
    )

    normalized_skills = []
    seen_skills: set[str] = set()
    for skill in raw.raw_skills:
        trimmed = skill.strip()
        lowered = trimmed.lower()
        if trimmed and lowered not in seen_skills:
            seen_skills.add(lowered)
            normalized_skills.append(trimmed)

    slug = _slugify(f"{clean_title}-{clean_company}-{raw.external_id}")

    return NormalizedOpportunity(
        external_id=raw.external_id,
        source_slug=raw.source_slug,
        slug=slug,
        title=clean_title,
        company_name=clean_company,
        opportunity_type=opportunity_type,
        work_mode=work_mode,
        location=raw.location.strip(),
        is_india_remote=is_india_remote,
        stipend_min=stipend_min,
        stipend_max=stipend_max,
        ctc_min_lpa=ctc_min_lpa,
        ctc_max_lpa=ctc_max_lpa,
        min_cgpa=extract_min_cgpa(eligibility_source),
        eligible_branches=extract_branches(eligibility_source),
        eligible_grad_years=extract_grad_years(eligibility_source),
        skills=normalized_skills,
        description=clean_description,
        apply_url=raw.apply_url.strip(),
        canonical_url=raw.canonical_url.strip(),
    )
