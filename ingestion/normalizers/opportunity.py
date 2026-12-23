from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
import hashlib
import json
import re
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

from ingestion.parsers.base import (
    classify_early_career,
    extract_branches,
    extract_grad_years,
    extract_max_backlogs,
    extract_min_cgpa,
    extract_qualifications,
    extract_skills,
    strip_html_tags,
)
from ingestion.sources.base import RawOpportunity
from ingestion.sources.policy import (
    classify_final_source,
    is_permitted_final_job_url,
)

INR_RANGE_RE = re.compile(
    r"(?:₹|rs\.?|inr)\s*([\d,]+)(?:\s*[-–to]+\s*(?:₹|rs\.?|inr)?\s*([\d,]+))?",
    re.IGNORECASE,
)
LPA_RANGE_RE = re.compile(
    r"(\d+(?:\.\d+)?)(?:\s*[-–to]+\s*(\d+(?:\.\d+)?))?\s*(?:lpa|lakhs?\s*(?:per\s+annum|p\.?a\.?)?)",
    re.IGNORECASE,
)

TRACKING_QUERY_PARAMS = {
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "gh_src",
    "lever-source",
    "ref",
    "source",
}


def normalize_canonical_url(raw_url: str) -> str:
    """Strip tracking parameters, fragments, and trailing slashes."""
    parsed = urlparse(raw_url.strip())
    kept_params = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=False)
        if k.lower() not in TRACKING_QUERY_PARAMS and not k.lower().startswith("utm_")
    ]
    cleaned_path = parsed.path.rstrip("/") or "/"
    return urlunparse(
        (
            parsed.scheme.lower(),
            parsed.netloc.lower(),
            cleaned_path,
            "",
            urlencode(kept_params),
            "",
        )
    )


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return cleaned[:120]


@dataclass(slots=True)
class NormalizedOpportunity:
    """Canonical opportunity shape aligned with Likely's PostgreSQL Job model."""

    external_id: str
    source_slug: str
    slug: str
    title: str
    company_name: str
    company_slug: str
    company_website_url: str | None
    opportunity_type: str
    work_mode: str
    location: str
    is_india_remote: bool
    stipend_min: int | None
    stipend_max: int | None
    ctc_min_lpa: float | None
    ctc_max_lpa: float | None
    min_cgpa: float | None
    max_active_backlogs: int | None
    eligible_branches: list[str]
    eligible_degrees: list[str]
    eligible_grad_years: list[int]
    skills: list[str]
    description: str
    apply_url: str
    canonical_url: str
    source_url: str | None = None
    source_platform: str | None = None
    source_type: str | None = None
    source_name: str | None = None
    posted_at: str | None = None
    deadline_at: str | None = None
    eligibility_notes: str | None = None
    content_hash: str = field(default="")

    def to_api_dict(self) -> dict[str, Any]:
        return {
            "externalId": self.external_id,
            "externalJobId": self.external_id,
            "slug": self.slug,
            "title": self.title,
            "companyName": self.company_name,
            "companySlug": self.company_slug,
            "companyWebsiteUrl": self.company_website_url,
            "canonicalUrl": self.canonical_url,
            "applyUrl": self.apply_url,
            "applicationUrl": self.apply_url,
            "originalApplicationUrl": self.apply_url,
            "sourceUrl": self.source_url or self.canonical_url,
            "sourcePlatform": self.source_platform,
            "sourceType": self.source_type,
            "sourceName": self.source_name or self.source_platform,
            "opportunityType": self.opportunity_type,
            "workMode": self.work_mode,
            "location": self.location,
            "isIndiaRemote": self.is_india_remote,
            "stipendMin": self.stipend_min,
            "stipendMax": self.stipend_max,
            "ctcMinLpa": self.ctc_min_lpa,
            "ctcMaxLpa": self.ctc_max_lpa,
            "minCgpa": self.min_cgpa,
            "maxActiveBacklogs": self.max_active_backlogs,
            "eligibleBranches": self.eligible_branches,
            "eligibleDegrees": self.eligible_degrees,
            "eligibleGradYears": self.eligible_grad_years,
            "skills": self.skills,
            "description": self.description,
            "eligibilityNotes": self.eligibility_notes,
            "postedAt": self.posted_at,
            "deadlineAt": self.deadline_at,
            "contentHash": self.content_hash,
        }


def _infer_work_mode(
    location: str,
    description: str,
    workplace_type: str | None = None,
    is_remote: bool | None = None,
) -> tuple[str, bool]:
    if is_remote is True or (workplace_type and workplace_type.lower() == "remote"):
        return "REMOTE", True
    if workplace_type and workplace_type.lower() == "hybrid":
        return "HYBRID", False
    if workplace_type and workplace_type.lower() == "onsite":
        return "ONSITE", False

    combined = f"{location} {description}".lower()
    if "remote" in combined:
        return "REMOTE", True
    if "hybrid" in combined:
        return "HYBRID", False
    return "ONSITE", False


def _parse_compensation(
    opportunity_type: str, compensation_text: str | None, description: str
) -> tuple[int | None, int | None, float | None, float | None]:
    search_text = compensation_text or description
    if not search_text:
        return None, None, None, None

    if opportunity_type == "INTERNSHIP":
        amounts: list[int] = []
        for match in INR_RANGE_RE.finditer(search_text):
            low = int(match.group(1).replace(",", ""))
            if 1000 <= low <= 500000:
                amounts.append(low)
            if match.group(2):
                high = int(match.group(2).replace(",", ""))
                if 1000 <= high <= 500000:
                    amounts.append(high)
        if amounts:
            return min(amounts), max(amounts), None, None

    lpas: list[float] = []
    for match in LPA_RANGE_RE.finditer(search_text):
        low = float(match.group(1))
        if 1.0 <= low <= 150.0:
            lpas.append(low)
        if match.group(2):
            high = float(match.group(2))
            if 1.0 <= high <= 150.0:
                lpas.append(high)
    if lpas:
        return None, None, min(lpas), max(lpas)

    return None, None, None, None


def _compute_content_hash(item: NormalizedOpportunity) -> str:
    payload = {
        "title": item.title,
        "location": item.location,
        "workMode": item.work_mode,
        "opportunityType": item.opportunity_type,
        "applyUrl": item.apply_url,
        "description": item.description,
        "stipendMin": item.stipend_min,
        "stipendMax": item.stipend_max,
        "ctcMinLpa": item.ctc_min_lpa,
        "ctcMaxLpa": item.ctc_max_lpa,
        "minCgpa": item.min_cgpa,
        "maxActiveBacklogs": item.max_active_backlogs,
        "eligibleBranches": sorted(item.eligible_branches),
        "eligibleDegrees": sorted(item.eligible_degrees),
        "eligibleGradYears": sorted(item.eligible_grad_years),
        "skills": sorted(s.lower().replace(" ", "-") for s in item.skills),
    }
    return hashlib.sha256(
        json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    ).hexdigest()


def _is_valid_external_url(raw_url: str | None) -> bool:
    if not raw_url or not isinstance(raw_url, str):
        return False
    try:
        parsed = urlparse(raw_url.strip())
    except ValueError:
        return False
    if parsed.scheme not in ("http", "https"):
        return False
    host = (parsed.hostname or "").lower()
    if not host or host in {
        "example.invalid",
        "example.com",
        "example.org",
        "example.net",
        "localhost",
        "127.0.0.1",
    }:
        return False
    if host.endswith((".invalid", ".local", ".example.com", ".example.org", ".example.net")):
        return False
    return True


def _is_expired_iso(deadline_iso: str | None) -> bool:
    if not deadline_iso:
        return False
    try:
        normalized = deadline_iso.strip().replace("Z", "+00:00")
        dt = datetime.fromisoformat(normalized)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt <= datetime.now(timezone.utc)
    except ValueError:
        return False


def normalize_opportunity(raw: RawOpportunity) -> NormalizedOpportunity | None:
    """Normalize a raw opportunity into Likely's canonical Job schema (or None if filtered out)."""
    if not raw.is_accepting_applications:
        return None

    clean_title = strip_html_tags(raw.title)
    clean_company = strip_html_tags(raw.company_name)
    if not clean_title or not clean_company:
        return None

    if (
        not _is_valid_external_url(raw.canonical_url)
        or not _is_valid_external_url(raw.apply_url)
        or not is_permitted_final_job_url(raw.apply_url)
        or not is_permitted_final_job_url(raw.source_url or raw.canonical_url)
    ):
        return None

    if _is_expired_iso(raw.deadline_at_iso):
        return None

    clean_description = strip_html_tags(raw.description)
    eligibility_source = f"{raw.eligibility_text or ''} {clean_description}".strip()

    opportunity_type = classify_early_career(
        clean_title,
        raw.employment_type or "",
        clean_description,
        early_career_only=raw.early_career_only,
    )
    if opportunity_type is None:
        return None

    work_mode, is_india_remote = _infer_work_mode(
        raw.location,
        clean_description,
        workplace_type=raw.workplace_type,
        is_remote=raw.is_remote,
    )
    stipend_min, stipend_max, ctc_min_lpa, ctc_max_lpa = _parse_compensation(
        opportunity_type, raw.compensation_text, clean_description
    )

    combined_skills = [*raw.raw_skills, *extract_skills(f"{clean_title} {clean_description}")]
    normalized_skills: list[str] = []
    seen_skills: set[str] = set()
    for skill in combined_skills:
        trimmed = skill.strip()
        lowered = trimmed.lower()
        if trimmed and lowered not in seen_skills:
            seen_skills.add(lowered)
            normalized_skills.append(trimmed)

    company_slug = raw.company_slug or _slugify(clean_company)
    slug = _slugify(f"{clean_title}-{clean_company}-{raw.external_id}")
    canonical_url = normalize_canonical_url(raw.canonical_url)

    source_type, source_name = classify_final_source(
        raw.apply_url,
        explicit_source_type=raw.source_type,
        explicit_source_name=raw.source_name or raw.source_platform,
    )

    normalized = NormalizedOpportunity(
        external_id=raw.external_id,
        source_slug=raw.source_slug,
        slug=slug,
        title=clean_title,
        company_name=clean_company,
        company_slug=company_slug,
        company_website_url=raw.company_website_url,
        opportunity_type=opportunity_type,
        work_mode=work_mode,
        location=raw.location.strip(),
        is_india_remote=is_india_remote,
        stipend_min=stipend_min,
        stipend_max=stipend_max,
        ctc_min_lpa=ctc_min_lpa,
        ctc_max_lpa=ctc_max_lpa,
        min_cgpa=extract_min_cgpa(eligibility_source),
        max_active_backlogs=extract_max_backlogs(eligibility_source),
        eligible_branches=extract_branches(eligibility_source),
        eligible_degrees=extract_qualifications(eligibility_source),
        eligible_grad_years=extract_grad_years(eligibility_source),
        skills=normalized_skills,
        description=clean_description,
        apply_url=raw.apply_url.strip(),
        canonical_url=canonical_url,
        source_url=normalize_canonical_url(raw.source_url) if _is_valid_external_url(raw.source_url) else canonical_url,
        source_platform=raw.source_platform or source_name,
        source_type=source_type,
        source_name=source_name,
        posted_at=raw.posted_at_iso,
        deadline_at=raw.deadline_at_iso,
        eligibility_notes=raw.eligibility_text,
    )
    normalized.content_hash = _compute_content_hash(normalized)
    return normalized
