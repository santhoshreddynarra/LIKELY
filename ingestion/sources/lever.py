from __future__ import annotations

from datetime import datetime, timezone
from ingestion.parsers.base import is_india_location, strip_html_tags
from ingestion.sources.base import RawOpportunity, SourceConfig
from ingestion.utils.http_client import RespectfulHttpClient


class LeverAdapter:
    """Adapter for Lever public Postings JSON API."""

    adapter_type = "lever"

    def __init__(self, http_client: RespectfulHttpClient) -> None:
        self.http_client = http_client

    def fetch_listings(self, source: SourceConfig) -> list[RawOpportunity]:
        url = (
            source.base_url
            if "mode=json" in source.base_url
            else f"{source.base_url.rstrip('/')}?mode=json"
        )

        response = self.http_client.get(
            url,
            rate_limit_ms=source.rate_limit_ms,
            respect_robots_txt=source.respect_robots_txt,
        )
        postings = response.json()
        if not isinstance(postings, list):
            return []

        results: list[RawOpportunity] = []
        for item in postings:
            external_id = str(item.get("id") or "").strip()
            title = str(item.get("text") or "").strip()
            hosted_url = str(item.get("hostedUrl") or "").strip()
            apply_url = str(item.get("applyUrl") or hosted_url).strip()
            if not external_id or not title or not hosted_url:
                continue

            categories = item.get("categories") or {}
            location = str(categories.get("location") or "").strip()
            if not location and isinstance(categories.get("allLocations"), list):
                all_locs = [str(loc).strip() for loc in categories["allLocations"] if loc]
                location = ", ".join(all_locs)
            if not location:
                location = str(item.get("country") or "India")

            sections: list[str] = []
            for key in ("descriptionPlain", "openingPlain", "descriptionBodyPlain", "additionalPlain"):
                val = item.get(key)
                if isinstance(val, str) and val.strip():
                    sections.append(val.strip())

            if not sections and isinstance(item.get("description"), str):
                sections.append(strip_html_tags(item["description"]))

            for list_block in item.get("lists") or []:
                header = str(list_block.get("text") or "").strip()
                content = strip_html_tags(str(list_block.get("content") or ""))
                if header or content:
                    sections.append(f"{header}: {content}".strip(": "))

            description = " ".join(sections).strip() or title

            if source.india_only and not (
                str(item.get("country") or "").upper() == "IN"
                or is_india_location(location, description)
            ):
                continue

            posted_at_iso: str | None = None
            created_at_ms = item.get("createdAt")
            if isinstance(created_at_ms, (int, float)):
                posted_at_iso = datetime.fromtimestamp(
                    created_at_ms / 1000.0, tz=timezone.utc
                ).isoformat()

            results.append(
                RawOpportunity(
                    external_id=external_id,
                    source_slug=source.slug,
                    title=title,
                    company_name=source.company_name,
                    company_slug=source.company_slug,
                    company_website_url=source.company_website_url,
                    apply_url=apply_url,
                    canonical_url=hosted_url,
                    location=location,
                    description=description,
                    employment_type=str(categories.get("commitment") or "").strip() or None,
                    workplace_type=str(item.get("workplaceType") or "").strip() or None,
                    early_career_only=source.early_career_only,
                    posted_at_iso=posted_at_iso,
                )
            )

        return results
