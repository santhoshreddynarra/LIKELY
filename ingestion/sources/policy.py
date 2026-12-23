from __future__ import annotations

from urllib.parse import urlparse

PLACEHOLDER_HOSTS: frozenset[str] = frozenset(
    {
        "example.invalid",
        "example.com",
        "example.org",
        "example.net",
        "localhost",
        "127.0.0.1",
        "0.0.0.0",
        "::1",
    }
)

DISALLOWED_JOB_BOARD_HOSTS: tuple[str, ...] = (
    "indeed.com",
    "indeed.co.in",
    "wellfound.com",
    "angel.co",
    "internshala.com",
    "naukri.com",
    "glassdoor.com",
    "glassdoor.co.in",
    "cutshort.io",
    "instahyre.com",
    "monster.com",
    "monsterindia.com",
    "foundit.in",
    "foundit.com",
    "shine.com",
    "timesjobs.com",
    "ziprecruiter.com",
    "simplyhired.com",
    "jooble.org",
    "adzuna.in",
    "adzuna.com",
    "talent.com",
    "unstop.com",
    "apna.co",
    "hirist.tech",
    "freshersworld.com",
    "ambitionbox.com",
    "snaphunt.com",
    "hirect.in",
    "google.com",
    "serpapi.com",
)


def _matches_domain(hostname: str, domain: str) -> bool:
    return hostname == domain or hostname.endswith(f".{domain}")


def is_valid_http_url(raw_url: str | None) -> bool:
    if not raw_url or not isinstance(raw_url, str):
        return False
    trimmed = raw_url.strip()
    if not trimmed:
        return False
    parsed = urlparse(trimmed)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
        return False
    host = (parsed.hostname or "").lower()
    if not host or host in PLACEHOLDER_HOSTS:
        return False
    if host.endswith(".invalid") or host.endswith(".local"):
        return False
    if host.endswith((".example.com", ".example.org", ".example.net")):
        return False
    return True


def is_disallowed_job_board_url(raw_url: str | None) -> bool:
    if not is_valid_http_url(raw_url):
        return True
    host = (urlparse(raw_url.strip()).hostname or "").lower()
    return any(_matches_domain(host, blocked) for blocked in DISALLOWED_JOB_BOARD_HOSTS)


def is_linkedin_jobs_url(raw_url: str | None) -> bool:
    if not is_valid_http_url(raw_url):
        return False
    parsed = urlparse(raw_url.strip())
    host = (parsed.hostname or "").lower()
    if not _matches_domain(host, "linkedin.com"):
        return False
    return "/jobs" in parsed.path.lower()


def is_official_company_career_url(raw_url: str | None) -> bool:
    if not is_valid_http_url(raw_url):
        return False
    if is_disallowed_job_board_url(raw_url):
        return False
    if is_linkedin_jobs_url(raw_url):
        return False
    host = (urlparse(raw_url.strip()).hostname or "").lower()
    # Reject bare linkedin.com URLs that are not /jobs listings
    if _matches_domain(host, "linkedin.com"):
        return False
    return True


def is_permitted_final_job_url(raw_url: str | None) -> bool:
    """Permit ONLY LinkedIn Jobs or official company career portals (including company ATS)."""
    return is_linkedin_jobs_url(raw_url) or is_official_company_career_url(raw_url)


def classify_final_source(
    raw_url: str | None,
    *,
    explicit_source_type: str | None = None,
    explicit_source_name: str | None = None,
) -> tuple[str, str]:
    """Return (sourceType, sourceName) for a validated final job URL."""
    if is_linkedin_jobs_url(raw_url):
        return (explicit_source_type or "JOB_BOARD", explicit_source_name or "LinkedIn Jobs")

    if raw_url and is_valid_http_url(raw_url):
        host = (urlparse(raw_url.strip()).hostname or "").lower()
        if _matches_domain(host, "greenhouse.io"):
            return (explicit_source_type or "ATS_FEED", explicit_source_name or "Greenhouse")
        if _matches_domain(host, "myworkdayjobs.com"):
            return (explicit_source_type or "ATS_FEED", explicit_source_name or "Workday")
        if _matches_domain(host, "lever.co"):
            return (explicit_source_type or "ATS_FEED", explicit_source_name or "Lever ATS")
        if _matches_domain(host, "ashbyhq.com"):
            return (explicit_source_type or "ATS_FEED", explicit_source_name or "Ashby ATS")

    return (
        explicit_source_type or "COMPANY_CAREERS",
        explicit_source_name or "Company Career Portal",
    )
