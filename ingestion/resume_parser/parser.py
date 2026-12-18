from __future__ import annotations

import re

from ingestion.parsers.base import (
    extract_branches,
    extract_min_cgpa,
    extract_qualifications,
    extract_skills,
)
from ingestion.resume_parser.schema import (
    ResumeEducationEntry,
    ResumeExperienceEntry,
    ResumeProjectEntry,
    StructuredResumeData,
)

MAX_RESUME_CHARS = 40_000
CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

SECTION_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (
        "education",
        re.compile(
            r"^(?:education|academic\s+(?:background|qualifications|details)|qualifications)\s*:?$",
            re.IGNORECASE,
        ),
    ),
    (
        "skills",
        re.compile(
            r"^(?:skills|technical\s+skills|core\s+skills|technologies|tech\s+stack|tools\s*&\s*technologies)\s*:?$",
            re.IGNORECASE,
        ),
    ),
    (
        "experience",
        re.compile(
            r"^(?:experience|work\s+experience|internships?|professional\s+experience|employment)\s*:?$",
            re.IGNORECASE,
        ),
    ),
    (
        "projects",
        re.compile(
            r"^(?:projects|academic\s+projects|personal\s+projects|key\s+projects)\s*:?$",
            re.IGNORECASE,
        ),
    ),
    (
        "other",
        re.compile(
            r"^(?:achievements|certifications?|awards|publications|positions\s+of\s+responsibility|extracurriculars|interests|summary|objective|profile)\s*:?$",
            re.IGNORECASE,
        ),
    ),
]

HEADER_NOISE_RE = re.compile(
    r"(?:@|https?://|github\.com|linkedin\.com|\+?\d[\d\s\-]{7,}|\bresume\b|\bcurriculum\s+vitae\b|\bpage\s+\d+)",
    re.IGNORECASE,
)

NAME_LINE_RE = re.compile(r"^[A-Za-z][A-Za-z.\s'-]{2,60}$")
YEAR_RANGE_RE = re.compile(r"\b(20\d{2})\s*[-–—to]+\s*(20\d{2}|present|current)\b", re.IGNORECASE)
SINGLE_YEAR_RE = re.compile(r"\b(20[1-3]\d)\b")
INSTITUTION_HINT_RE = re.compile(
    r"\b(?:university|institute|college|iit|nit|iiit|bits|vit|srm|manipal|school|academy|polytechnic)\b",
    re.IGNORECASE,
)
DURATION_RE = re.compile(
    r"(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+20\d{2}|20\d{2})\s*[-–—to]+\s*"
    r"(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+20\d{2}|20\d{2}|present|current)",
    re.IGNORECASE,
)
INJECTION_PHRASE_RE = re.compile(
    r"(?:ignore\s+(?:all\s+)?previous\s+instructions|system\s+prompt|you\s+must\s+output|assistant\s*:)",
    re.IGNORECASE,
)


def sanitize_untrusted_text(raw_text: str) -> str:
    """Sanitize raw extracted document text before parsing."""
    cleaned = CONTROL_CHARS_RE.sub(" ", raw_text)
    cleaned = cleaned.replace("\r\n", "\n").replace("\r", "\n")
    return cleaned[:MAX_RESUME_CHARS].strip()


def _dedupe_preserve_order(items: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for item in items:
        trimmed = item.strip()
        lowered = trimmed.lower()
        if trimmed and lowered not in seen:
            seen.add(lowered)
            result.append(trimmed)
    return result


def _split_sections(lines: list[str]) -> dict[str, list[str]]:
    sections: dict[str, list[str]] = {
        "header": [],
        "education": [],
        "skills": [],
        "experience": [],
        "projects": [],
        "other": [],
    }
    current = "header"

    for raw_line in lines:
        line = re.sub(r"\s+", " ", raw_line).strip()
        if not line:
            continue
        if INJECTION_PHRASE_RE.search(line):
            continue

        matched_section: str | None = None
        for sec_name, pattern in SECTION_PATTERNS:
            if pattern.match(line):
                matched_section = sec_name
                break

        if matched_section:
            current = matched_section
            continue

        sections[current].append(line)

    return sections


def _extract_name(header_lines: list[str]) -> str | None:
    for line in header_lines[:6]:
        if HEADER_NOISE_RE.search(line):
            continue
        cleaned = re.sub(r"[|•·]", " ", line).strip()
        words = cleaned.split()
        if 1 <= len(words) <= 4 and NAME_LINE_RE.match(cleaned):
            # Avoid picking location-only lines like "Bengaluru, India"
            if "," not in line:
                return cleaned
    return None


def _extract_year_from_line(line: str) -> int | None:
    range_match = YEAR_RANGE_RE.search(line)
    if range_match:
        end_token = range_match.group(2)
        if end_token.isdigit():
            yr = int(end_token)
            if 2010 <= yr <= 2035:
                return yr
    years = [int(m.group(1)) for m in SINGLE_YEAR_RE.finditer(line)]
    valid = [y for y in years if 2010 <= y <= 2035]
    return max(valid) if valid else None


def _parse_education(edu_lines: list[str]) -> list[ResumeEducationEntry]:
    if not edu_lines:
        return []

    entries: list[ResumeEducationEntry] = []
    # Group lines into entries when we see a new institution or degree
    blocks: list[list[str]] = []
    for line in edu_lines:
        starts_new = bool(
            INSTITUTION_HINT_RE.search(line)
            or (extract_qualifications(line) and (not blocks or any(extract_qualifications(x) for x in blocks[-1])))
        )
        if starts_new or not blocks:
            blocks.append([line])
        else:
            blocks[-1].append(line)

    for block in blocks:
        joined = " ".join(block)
        degrees = extract_qualifications(joined)
        branches = extract_branches(joined)
        cgpa = extract_min_cgpa(joined)
        grad_year = _extract_year_from_line(joined)

        institution: str | None = None
        for line in block:
            if INSTITUTION_HINT_RE.search(line):
                inst = DURATION_RE.sub("", line)
                inst = YEAR_RANGE_RE.sub("", inst).strip(" ,|-–•")
                if inst:
                    institution = inst[:140]
                    break

        if institution or degrees or grad_year or cgpa:
            entries.append(
                ResumeEducationEntry(
                    institution=institution,
                    degree=degrees[0] if degrees else None,
                    branch=branches[0] if branches else None,
                    graduationYear=grad_year,
                    cgpa=cgpa,
                )
            )

    return entries


def _parse_skills_section(skill_lines: list[str], full_text: str) -> tuple[list[str], list[str]]:
    section_skills: list[str] = []
    for line in skill_lines:
        # Strip category prefix like "Languages:" or "Frameworks & Tools:"
        stripped = re.sub(r"^[A-Za-z\s&/+]{2,30}:\s*", "", line)
        for token in re.split(r"[,|•·/]+", stripped):
            candidate = token.strip()
            if 1 <= len(candidate) <= 35 and not INJECTION_PHRASE_RE.search(candidate):
                # Prefer canonical matches when known
                canonical = extract_skills(candidate)
                if canonical:
                    section_skills.extend(canonical)
                elif len(candidate.split()) <= 3:
                    section_skills.append(candidate)

    curated_from_doc = extract_skills(full_text)
    all_skills = _dedupe_preserve_order([*curated_from_doc, *section_skills])
    technologies = _dedupe_preserve_order(curated_from_doc)
    return all_skills, technologies


def _parse_experience(exp_lines: list[str]) -> list[ResumeExperienceEntry]:
    if not exp_lines:
        return []

    entries: list[ResumeExperienceEntry] = []
    current: dict | None = None

    for line in exp_lines:
        is_bullet = line.startswith(("-", "•", "*"))
        clean_line = line.lstrip("-•* ").strip()
        if not clean_line:
            continue

        if is_bullet and current is not None:
            current["highlights"].append(clean_line[:240])
            continue

        duration_match = DURATION_RE.search(clean_line)
        duration = duration_match.group(0).strip() if duration_match else None
        without_duration = (
            DURATION_RE.sub("", clean_line).strip(" |,–-") if duration else clean_line
        )

        # Patterns like "Software Engineering Intern | Razorpay" or "Backend Intern - Acme" or "Intern, Foo"
        parts = [
            p.strip()
            for p in re.split(r"\s*(?:\||@|—|–|\s+-\s+|\s+at\s+)\s*", without_duration, maxsplit=1)
            if p.strip()
        ]

        if len(parts) >= 1 and (not is_bullet or current is None):
            if current is not None:
                entries.append(ResumeExperienceEntry(**current))
            role = parts[0][:160]
            organization = parts[1][:160] if len(parts) > 1 else None
            current = {
                "role": role,
                "organization": organization,
                "duration": duration,
                "highlights": [],
            }
        elif current is not None:
            current["highlights"].append(clean_line[:240])

    if current is not None:
        entries.append(ResumeExperienceEntry(**current))

    return entries


def _parse_projects(proj_lines: list[str]) -> list[ResumeProjectEntry]:
    if not proj_lines:
        return []

    entries: list[ResumeProjectEntry] = []
    current: dict | None = None

    for line in proj_lines:
        is_bullet = line.startswith(("-", "•", "*"))
        clean_line = line.lstrip("-•* ").strip()
        if not clean_line:
            continue

        if is_bullet and current is not None:
            existing_desc = current["description"]
            current["description"] = (
                f"{existing_desc} {clean_line}".strip()[:1000]
                if existing_desc
                else clean_line[:1000]
            )
            current["technologies"] = _dedupe_preserve_order(
                [*current["technologies"], *extract_skills(clean_line)]
            )
            continue

        # Header line e.g. "Likely Discovery Engine | Python, FastAPI, PostgreSQL"
        parts = [p.strip() for p in re.split(r"\s*\|\s*|\s+-\s+", clean_line, maxsplit=1) if p.strip()]
        if current is not None:
            entries.append(ResumeProjectEntry(**current))

        title = parts[0][:180]
        tech_hint = parts[1] if len(parts) > 1 else ""
        techs = extract_skills(f"{title} {tech_hint}")
        current = {
            "title": title,
            "technologies": techs,
            "description": tech_hint[:1000] if tech_hint and not techs else None,
        }

    if current is not None:
        entries.append(ResumeProjectEntry(**current))

    return entries


def parse_resume_text(raw_text: str) -> StructuredResumeData:
    """Convert untrusted extracted resume text into validated StructuredResumeData."""
    sanitized = sanitize_untrusted_text(raw_text)
    if not sanitized:
        return StructuredResumeData(
            warnings=["No readable text could be extracted from this resume."]
        )

    lines = sanitized.split("\n")
    sections = _split_sections(lines)

    name = _extract_name(sections["header"])
    education = _parse_education(sections["education"])

    graduation_year = next(
        (entry.graduationYear for entry in education if entry.graduationYear is not None),
        None,
    )
    if graduation_year is None:
        # Check header/other lines only with explicit graduation wording
        for line in [*sections["header"], *sections["other"]]:
            if re.search(r"\b(?:graduat|batch|class\s+of)\b", line, re.IGNORECASE):
                graduation_year = _extract_year_from_line(line)
                if graduation_year:
                    break

    skills, technologies = _parse_skills_section(sections["skills"], sanitized)
    experience = _parse_experience(sections["experience"])
    projects = _parse_projects(sections["projects"])

    # Merge technologies extracted from projects & experience
    proj_exp_tech = [
        tech
        for proj in projects
        for tech in proj.technologies
    ]
    technologies = _dedupe_preserve_order([*technologies, *proj_exp_tech])

    warnings: list[str] = []
    if not name:
        warnings.append("Candidate name could not be confidently detected; please review.")
    if not education:
        warnings.append("Education details were not clearly detected; please review.")
    if not skills:
        warnings.append("No skills detected automatically; please add your skills.")

    return StructuredResumeData(
        name=name,
        education=education,
        graduationYear=graduation_year,
        skills=skills,
        experience=experience,
        projects=projects,
        technologies=technologies,
        warnings=warnings,
    )
