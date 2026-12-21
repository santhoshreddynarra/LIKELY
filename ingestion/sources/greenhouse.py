from __future__ import annotations

from ingestion.parsers.base import is_india_location, strip_html_tags
from ingestion.sources.base import RawOpportunity, SourceConfig
from ingestion.utils.http_client import RespectfulHttpClient


class GreenhouseAdapter:
    """Adapter for Greenhouse public Job Board JSON API."""

    adapter_type = "greenhouse"

    def __init__(self, http_client: RespectfulHttpClient) -> None:
        self.http_client = http_client

    def fetch_listings(self, source: SourceConfig) -> list[RawOpportunity]:
        board_token = source.config.get("board_token")
        url = (
            f"https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs?content=true"
            if board_token and "boards-api.greenhouse.io" not in source.base_url
            else f"{source.base_url.rstrip('/')}?content=true"
            if "content=" not in source.base_url
            else source.base_url
        )

        response = self.http_client.get(
            url,
            rate_limit_ms=source.rate_limit_ms,
            respect_robots_txt=source.respect_robots_txt,
        )
        payload = response.json()
        jobs = payload.get("jobs", [])

        results: list[RawOpportunity] = []
        for item in jobs:
            title = str(item.get("title") or "").strip()
            external_id = str(item.get("id") or "").strip()
            absolute_url = str(item.get("absolute_url") or "").strip()
            if not title or not external_id or not absolute_url:
                continue

            location_obj = item.get("location") or {}
            location = str(location_obj.get("name") or "").strip() or "India"
            description = strip_html_tags(str(item.get("content") or ""))

            if source.india_only and not is_india_location(location, description):
                continue

            employment_type = item.get("employment")
            company_name = str(item.get("company_name") or source.company_name).strip()

            results.append(
                RawOpportunity(
                    external_id=external_id,
                    source_slug=source.slug,
                    title=title,
                    company_name=company_name,
                    company_slug=source.company_slug,
                    company_website_url=source.company_website_url,
                    apply_url=absolute_url,
                    canonical_url=absolute_url,
                    source_url=absolute_url,
                    source_platform="Greenhouse",
                    location=location,
                    description=description or title,
                    employment_type=str(employment_type) if employment_type else None,
                    early_career_only=source.early_career_only,
                    posted_at_iso=item.get("first_published") or item.get("updated_at"),
                    deadline_at_iso=item.get("application_deadline"),
                )
            )

        return results
