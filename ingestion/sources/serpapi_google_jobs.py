from __future__ import annotations

import os
from typing import Any
from urllib.parse import urlencode

from ingestion.sources.base import RawOpportunity, SourceConfig
from ingestion.sources.policy import (
    classify_final_source,
    is_linkedin_jobs_url,
    is_official_company_career_url,
    is_permitted_final_job_url,
)
from ingestion.utils.http_client import RespectfulHttpClient, SourceAccessError

SERPAPI_ENDPOINT = "https://serpapi.com/search.json"


def _select_permitted_urls(job: dict[str, Any]) -> tuple[str, str] | None:
    """
    Inspect SerpApi apply_options / related_links and return (apply_url, source_url)
    ONLY when a link resolves to an official company career portal or LinkedIn Jobs.
    Disallowed job boards (Indeed, Wellfound, Internshala, Naukri, Glassdoor, etc.)
    are strictly rejected.
    """
    candidates: list[str] = []
    for opt in job.get("apply_options") or []:
        link = opt.get("link")
        if isinstance(link, str) and is_permitted_final_job_url(link):
            candidates.append(link.strip())

    for rel in job.get("related_links") or []:
        link = rel.get("link")
        if isinstance(link, str) and is_permitted_final_job_url(link):
            candidates.append(link.strip())

    if not candidates:
        return None

    company_urls = [u for u in candidates if is_official_company_career_url(u)]
    linkedin_urls = [u for u in candidates if is_linkedin_jobs_url(u)]

    if company_urls:
        return company_urls[0], company_urls[0]
    if linkedin_urls:
        return linkedin_urls[0], linkedin_urls[0]
    return None


class SerpApiGoogleJobsAdapter:
    """
    Discovery-only adapter using SerpApi Google Jobs.
    Never stores aggregator URLs; only ingests listings whose apply_options resolve
    to an official company career portal or LinkedIn Jobs.
    """

    adapter_type = "serpapi_google_jobs"

    def __init__(self, http_client: RespectfulHttpClient) -> None:
        self.http_client = http_client

    def fetch_listings(self, source: SourceConfig) -> list[RawOpportunity]:
        api_key = str(
            source.config.get("api_key") or os.getenv("SERPAPI_API_KEY", "")
        ).strip()
        if not api_key:
            raise SourceAccessError(
                "SERPAPI_API_KEY is required for serpapi_google_jobs discovery"
            )

        query = str(
            source.config.get("query") or "Software Engineer Intern OR Fresher India"
        )
        location = str(source.config.get("location") or "India")
        gl = str(source.config.get("gl") or "in")
        hl = str(source.config.get("hl") or "en")

        results: list[RawOpportunity] = []
        seen_ids: set[str] = set()
        next_page_token: str | None = None

        while True:
            params: dict[str, str] = {
                "engine": "google_jobs",
                "q": query,
                "location": location,
                "gl": gl,
                "hl": hl,
                "api_key": api_key,
            }
            if next_page_token:
                params["next_page_token"] = next_page_token

            url = f"{SERPAPI_ENDPOINT}?{urlencode(params)}"
            response = self.http_client.get(
                url,
                rate_limit_ms=source.rate_limit_ms,
                respect_robots_txt=False,
            )
            payload = response.json()
            jobs = payload.get("jobs_results") or []
            if not jobs:
                break

            for job in jobs:
                selected = _select_permitted_urls(job)
                if not selected:
                    continue

                apply_url, source_url = selected
                external_id = str(
                    job.get("job_id") or f"{job.get('company_name', '')}-{job.get('title', '')}"
                ).strip()
                if not external_id or external_id in seen_ids:
                    continue
                seen_ids.add(external_id)

                company_name = str(job.get("company_name") or "").strip()
                title = str(job.get("title") or "").strip()
                if not company_name or not title:
                    continue

                source_type, source_name = classify_final_source(apply_url)
                extensions = job.get("detected_extensions") or {}
                schedule_type = str(extensions.get("schedule_type") or "")
                is_remote = bool(extensions.get("work_from_home"))

                results.append(
                    RawOpportunity(
                        external_id=external_id,
                        source_slug=source.slug,
                        title=title,
                        company_name=company_name,
                        apply_url=apply_url,
                        canonical_url=source_url,
                        source_url=source_url,
                        source_type=source_type,
                        source_name=source_name,
                        source_platform=source_name,
                        location=str(job.get("location") or "India"),
                        description=str(job.get("description") or ""),
                        employment_type=schedule_type or None,
                        is_remote=is_remote,
                        early_career_only=source.early_career_only,
                    )
                )

            pagination = payload.get("serpapi_pagination") or {}
            next_token = pagination.get("next_page_token")
            if not next_token or next_token == next_page_token:
                break
            next_page_token = str(next_token)

        return results
