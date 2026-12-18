from __future__ import annotations

from ingestion.parsers.base import is_india_location, strip_html_tags
from ingestion.sources.base import RawOpportunity, SourceConfig
from ingestion.utils.http_client import RespectfulHttpClient


class AshbyAdapter:
    """Adapter for Ashby public Job Board Posting API."""

    adapter_type = "ashby"

    def __init__(self, http_client: RespectfulHttpClient) -> None:
        self.http_client = http_client

    def fetch_listings(self, source: SourceConfig) -> list[RawOpportunity]:
        url = (
            source.base_url
            if "includeCompensation=" in source.base_url
            else f"{source.base_url.rstrip('/')}?includeCompensation=true"
        )

        response = self.http_client.get(
            url,
            rate_limit_ms=source.rate_limit_ms,
            respect_robots_txt=source.respect_robots_txt,
        )
        payload = response.json()
        jobs = payload.get("jobs", []) if isinstance(payload, dict) else []

        results: list[RawOpportunity] = []
        for item in jobs:
            if item.get("isListed") is False:
                continue

            external_id = str(item.get("id") or "").strip()
            title = str(item.get("title") or "").strip()
            job_url = str(item.get("jobUrl") or "").strip()
            apply_url = str(item.get("applyUrl") or job_url).strip()
            if not external_id or not title or not job_url:
                continue

            primary_loc = str(item.get("location") or "").strip()
            secondary = item.get("secondaryLocations") or []
            secondary_names = [
                str(loc.get("location") or "").strip()
                for loc in secondary
                if isinstance(loc, dict) and loc.get("location")
            ]
            all_locations_str = ", ".join(
                loc for loc in [primary_loc, *secondary_names] if loc
            ) or "India"

            description = str(item.get("descriptionPlain") or "").strip()
            if not description:
                description = strip_html_tags(str(item.get("descriptionHtml") or ""))
            description = description or title

            if source.india_only and not is_india_location(
                all_locations_str, description
            ):
                continue

            compensation_text: str | None = None
            if item.get("shouldDisplayCompensationOnJobPostings"):
                comp = item.get("compensation")
                if isinstance(comp, dict):
                    summary = comp.get("compensationTierSummary") or comp.get("summary")
                    if isinstance(summary, str) and summary.strip():
                        compensation_text = summary.strip()

            results.append(
                RawOpportunity(
                    external_id=external_id,
                    source_slug=source.slug,
                    title=title,
                    company_name=source.company_name,
                    company_slug=source.company_slug,
                    company_website_url=source.company_website_url,
                    apply_url=apply_url,
                    canonical_url=job_url,
                    location=primary_loc or all_locations_str,
                    description=description,
                    employment_type=str(item.get("employmentType") or "").strip() or None,
                    workplace_type=str(item.get("workplaceType") or "").strip() or None,
                    is_remote=bool(item.get("isRemote"))
                    if item.get("isRemote") is not None
                    else None,
                    early_career_only=source.early_career_only,
                    compensation_text=compensation_text,
                    posted_at_iso=item.get("publishedAt"),
                )
            )

        return results
